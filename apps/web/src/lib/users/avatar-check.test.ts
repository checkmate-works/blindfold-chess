import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The module under test keeps its Rekognition client between calls, so every
// test loads a fresh copy (`vi.resetModules` in `beforeEach`). The mocks are
// hoisted so that each fresh copy is wired to these same functions.
const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  RekognitionClient: vi.fn(),
  awsCredentialsProvider: vi.fn(),
  checkRateLimit: vi.fn(),
  countActionEventsInWindow: vi.fn(),
}));

vi.mock('@aws-sdk/client-rekognition', () => ({
  RekognitionClient: mocks.RekognitionClient,
  DetectModerationLabelsCommand: vi.fn(function DetectModerationLabelsCommand(
    this: { input: unknown },
    input: unknown
  ) {
    this.input = input;
  }),
}));

vi.mock('@vercel/oidc-aws-credentials-provider', () => ({
  awsCredentialsProvider: mocks.awsCredentialsProvider,
}));

vi.mock('@sentry/nextjs');

// The real configs, with the two database reads replaced. `@/lib/db` is
// mocked too because loading the real rate-limit module pulls it in.
vi.mock('@/lib/db', () => ({ db: {}, rateLimitEvents: {} }));
vi.mock('@/lib/security/rate-limit', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/security/rate-limit')>()),
  checkRateLimit: mocks.checkRateLimit,
  countActionEventsInWindow: mocks.countActionEventsInWindow,
}));

const JPEG = Buffer.from('jpeg-bytes');
const MEMBER = { userId: 'user-1' };
const ROLE_ARN = 'arn:aws:iam::000000000000:role/blindfold-chess-app-avatar-check';

let avatarCheck: typeof import('./avatar-check');
let Sentry: typeof import('@sentry/nextjs');

/** A production deployment on Vercel, with the service configured. */
function useService() {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('AVATAR_CHECK_AWS_ROLE_ARN', ROLE_ARN);
  vi.stubEnv('AVATAR_CHECK_AWS_REGION', 'us-east-1');
}

/** Local development: no AWS configuration at all. */
function useStub() {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VERCEL_ENV', undefined);
  vi.stubEnv('AVATAR_CHECK_AWS_ROLE_ARN', undefined);
  vi.stubEnv('AVATAR_CHECK_AWS_REGION', undefined);
}

function sentInput() {
  return mocks.send.mock.calls[0][0].input as { Image: { Bytes: Buffer }; MinConfidence: number };
}

function sentryMessages(): string[] {
  return vi.mocked(Sentry.captureMessage).mock.calls.map(([message]) => message as string);
}

beforeEach(async () => {
  vi.resetModules();
  avatarCheck = await import('./avatar-check');
  Sentry = await import('@sentry/nextjs');

  mocks.RekognitionClient.mockImplementation(function RekognitionClient() {
    return { send: mocks.send };
  });
  mocks.awsCredentialsProvider.mockImplementation(({ roleArn }: { roleArn: string }) => {
    return Object.assign(async () => ({}), { roleArn });
  });
  mocks.countActionEventsInWindow.mockResolvedValue(0);
  mocks.checkRateLimit.mockResolvedValue({ success: true });
  mocks.send.mockResolvedValue({ ModerationLabels: [] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  useService();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('avatarCheckMode', () => {
  it.each([
    ['production', 'production', 'service'],
    ['production', undefined, 'service'],
    ['production', 'staging', 'service'],
    ['production', 'preview', 'stub'],
    ['production', 'development', 'stub'],
    ['development', undefined, 'stub'],
    ['test', undefined, 'stub'],
  ] as const)(
    'with NODE_ENV=%s and VERCEL_ENV=%s is %s (stub only on evidence that this is not production)',
    (nodeEnv, vercelEnv, mode) => {
      vi.stubEnv('NODE_ENV', nodeEnv);
      vi.stubEnv('VERCEL_ENV', vercelEnv);

      expect(avatarCheck.avatarCheckMode()).toBe(mode);
    }
  );
});

describe('checkAvatarImage against the service', () => {
  it('passes an image the service returns no labels for', async () => {
    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'passed',
    });
  });

  it('sends the given JPEG bytes with the minimum confidence', async () => {
    await avatarCheck.checkAvatarImage(JPEG, MEMBER);

    expect(sentInput()).toEqual({
      Image: { Bytes: JPEG },
      MinConfidence: avatarCheck.AVATAR_CHECK_MIN_CONFIDENCE,
    });
  });

  it('builds the client for the configured region with credentials of the configured role', async () => {
    vi.stubEnv('AVATAR_CHECK_AWS_REGION', 'eu-west-1');

    await avatarCheck.checkAvatarImage(JPEG, MEMBER);

    // No audience: the token carries the team's default one, which the
    // role's trust policy expects.
    expect(mocks.awsCredentialsProvider).toHaveBeenCalledWith({ roleArn: ROLE_ARN });
    const credentials = mocks.awsCredentialsProvider.mock.results[0].value;
    expect(mocks.RekognitionClient).toHaveBeenCalledWith({ region: 'eu-west-1', credentials });
  });

  it('reuses one client across calls, so the role is not assumed again on every check', async () => {
    await avatarCheck.checkAvatarImage(JPEG, MEMBER);
    await avatarCheck.checkAvatarImage(JPEG, MEMBER);

    expect(mocks.RekognitionClient).toHaveBeenCalledTimes(1);
    expect(mocks.awsCredentialsProvider).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it('builds a new client when the role changes', async () => {
    await avatarCheck.checkAvatarImage(JPEG, MEMBER);
    vi.stubEnv('AVATAR_CHECK_AWS_ROLE_ARN', `${ROLE_ARN}-2`);
    await avatarCheck.checkAvatarImage(JPEG, MEMBER);

    expect(mocks.RekognitionClient).toHaveBeenCalledTimes(2);
  });

  it('passes an abort signal to the service call', async () => {
    await avatarCheck.checkAvatarImage(JPEG, MEMBER);

    const options = mocks.send.mock.calls[0][1] as { abortSignal: AbortSignal };
    expect(options.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('rejects when the service has not answered in 5 seconds, even if it ignores the signal', async () => {
    vi.useFakeTimers();
    mocks.send.mockReturnValue(new Promise(() => {}));

    const settled = vi.fn();
    const result = avatarCheck.checkAvatarImage(JPEG, MEMBER);
    result.then(settled, settled);
    const assertion = expect(result).rejects.toThrow('timed out');

    await vi.advanceTimersByTimeAsync(4_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    const options = mocks.send.mock.calls[0][1] as { abortSignal: AbortSignal };
    expect(options.abortSignal.aborted).toBe(true);
  });

  it('leaves no timer behind once the service has answered', async () => {
    vi.useFakeTimers();

    await avatarCheck.checkAvatarImage(JPEG, MEMBER);

    expect(vi.getTimerCount()).toBe(0);
  });

  it('flags an image whose label is listed, naming the label', async () => {
    mocks.send.mockResolvedValue({
      ModerationLabels: [{ Name: 'Hate Symbols', ParentName: '', Confidence: 91 }],
    });

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'flagged',
      labels: ['Hate Symbols'],
    });
  });

  it('flags an image whose label sits under a listed parent, naming the parent once', async () => {
    mocks.send.mockResolvedValue({
      ModerationLabels: [
        { Name: 'Exposed Female Genitalia', ParentName: 'Explicit Nudity', Confidence: 88 },
        { Name: 'Exposed Male Genitalia', ParentName: 'Explicit Nudity', Confidence: 70 },
      ],
    });

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'flagged',
      labels: ['Explicit Nudity'],
    });
  });

  it.each([
    ['Swimwear or Underwear', ''],
    ['Kissing on the Lips', 'Romantic Activity'],
    ['Weapons', 'Violence'],
    ['Alcoholic Beverages', 'Alcohol'],
  ])(
    'passes an image labelled only %s, which chess avatars legitimately show',
    async (Name, ParentName) => {
      mocks.send.mockResolvedValue({ ModerationLabels: [{ Name, ParentName, Confidence: 95 }] });

      await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
        verdict: 'passed',
      });
    }
  );

  it('lets a service failure propagate so the caller refuses the upload', async () => {
    mocks.send.mockRejectedValue(new Error('ThrottlingException'));

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).rejects.toThrow('ThrottlingException');
  });

  it('calls the service even when AVATAR_CHECK_STUB is set', async () => {
    vi.stubEnv('AVATAR_CHECK_STUB', 'passed');
    mocks.send.mockResolvedValue({
      ModerationLabels: [{ Name: 'Hate Symbols', ParentName: '', Confidence: 91 }],
    });

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'flagged',
      labels: ['Hate Symbols'],
    });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  describe('when the configuration is incomplete', () => {
    it.each(['AVATAR_CHECK_AWS_ROLE_ARN', 'AVATAR_CHECK_AWS_REGION'])(
      'returns unconfigured and warns in Sentry, without calling the service or spending a limit, when %s is unset — even with AVATAR_CHECK_STUB=passed',
      async (name) => {
        vi.stubEnv(name, '');
        vi.stubEnv('AVATAR_CHECK_STUB', 'passed');

        await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
          verdict: 'unconfigured',
        });
        expect(mocks.send).not.toHaveBeenCalled();
        expect(mocks.RekognitionClient).not.toHaveBeenCalled();
        expect(mocks.checkRateLimit).not.toHaveBeenCalled();
        expect(mocks.countActionEventsInWindow).not.toHaveBeenCalled();
        expect(Sentry.captureMessage).toHaveBeenCalledWith('avatar-check-unconfigured', {
          level: 'warning',
          extra: { missing: [name] },
        });
      }
    );

    it('does not pass on a production build without VERCEL_ENV', async () => {
      vi.stubEnv('VERCEL_ENV', undefined);
      vi.stubEnv('AVATAR_CHECK_AWS_ROLE_ARN', undefined);
      vi.stubEnv('AVATAR_CHECK_AWS_REGION', undefined);

      await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
        verdict: 'unconfigured',
      });
      expect(sentryMessages()).toEqual(['avatar-check-unconfigured']);
    });
  });

  describe('per-member limit', () => {
    it('spends one check_avatar event from the member before calling the service', async () => {
      await avatarCheck.checkAvatarImage(JPEG, MEMBER);

      expect(mocks.checkRateLimit).toHaveBeenCalledWith('user-1', {
        action: 'check_avatar',
        maxAttempts: 20,
        windowMs: 86_400_000,
      });
      expect(mocks.checkRateLimit.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.send.mock.invocationCallOrder[0]
      );
    });

    it('returns rate_limited without calling the service once the member is over the limit', async () => {
      mocks.checkRateLimit.mockResolvedValue({ error: 'rateLimited' });

      await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
        verdict: 'rate_limited',
      });
      expect(mocks.send).not.toHaveBeenCalled();
    });

    it('does not apply to the cron, which records no event', async () => {
      await expect(avatarCheck.checkAvatarImage(JPEG, 'cron')).resolves.toEqual({
        verdict: 'passed',
      });
      expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    });
  });

  describe('site-wide daily budget', () => {
    it('throws without calling the service or spending the member limit once the budget is spent', async () => {
      mocks.countActionEventsInWindow.mockResolvedValue(avatarCheck.AVATAR_CHECK_DAILY_BUDGET);

      await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).rejects.toBeInstanceOf(
        avatarCheck.AvatarCheckBudgetExhaustedError
      );
      expect(mocks.send).not.toHaveBeenCalled();
      expect(mocks.checkRateLimit).not.toHaveBeenCalled();
      expect(sentryMessages()).toEqual(['avatar-check-budget-exhausted']);
      expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it('applies to the cron too', async () => {
      mocks.countActionEventsInWindow.mockResolvedValue(avatarCheck.AVATAR_CHECK_DAILY_BUDGET + 3);

      await expect(avatarCheck.checkAvatarImage(JPEG, 'cron')).rejects.toBeInstanceOf(
        avatarCheck.AvatarCheckBudgetExhaustedError
      );
      expect(mocks.send).not.toHaveBeenCalled();
    });

    it('counts check_avatar events across all members over 24 hours', async () => {
      mocks.countActionEventsInWindow.mockResolvedValue(avatarCheck.AVATAR_CHECK_DAILY_BUDGET - 1);

      await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
        verdict: 'passed',
      });
      expect(mocks.countActionEventsInWindow).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'check_avatar', windowMs: 86_400_000 })
      );
    });
  });
});

describe('checkAvatarImage with the stub', () => {
  beforeEach(() => {
    useStub();
  });

  function expectNoClient() {
    expect(mocks.RekognitionClient).not.toHaveBeenCalled();
    expect(mocks.awsCredentialsProvider).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  }

  it('passes by default, without building a client', async () => {
    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'passed',
    });
    expectNoClient();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('passes with AVATAR_CHECK_STUB=passed', async () => {
    vi.stubEnv('AVATAR_CHECK_STUB', 'passed');

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'passed',
    });
    expectNoClient();
  });

  // A `.env` line `AVATAR_CHECK_STUB=` sets the empty string; it means
  // "not chosen", not a typo, so it passes like an unset variable.
  it('passes like unset when AVATAR_CHECK_STUB is empty, without building a client', async () => {
    vi.stubEnv('AVATAR_CHECK_STUB', '');

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'passed',
    });
    expectNoClient();
  });

  it('flags with the label Stub when AVATAR_CHECK_STUB=flagged', async () => {
    vi.stubEnv('AVATAR_CHECK_STUB', 'flagged');

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'flagged',
      labels: ['Stub'],
    });
    expectNoClient();
  });

  it('throws, like a service outage, when AVATAR_CHECK_STUB=unavailable', async () => {
    vi.stubEnv('AVATAR_CHECK_STUB', 'unavailable');

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).rejects.toThrow('unavailable');
    expectNoClient();
  });

  it('throws on an unknown AVATAR_CHECK_STUB rather than passing a typo, naming the allowed values', async () => {
    vi.stubEnv('AVATAR_CHECK_STUB', 'pased');

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).rejects.toThrow(
      'AVATAR_CHECK_STUB is "pased"; expected one of passed, flagged, unavailable'
    );
    expectNoClient();
  });

  it('answers on a Preview deployment even with the service configured', async () => {
    useService();
    vi.stubEnv('VERCEL_ENV', 'preview');

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'passed',
    });
    expectNoClient();
  });

  it('still throws AvatarCheckBudgetExhaustedError once the site-wide budget is spent', async () => {
    mocks.countActionEventsInWindow.mockResolvedValue(avatarCheck.AVATAR_CHECK_DAILY_BUDGET);

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).rejects.toBeInstanceOf(
      avatarCheck.AvatarCheckBudgetExhaustedError
    );
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
  });

  it("still returns rate_limited once the member's limit is spent", async () => {
    mocks.checkRateLimit.mockResolvedValue({ error: 'rateLimited' });

    await expect(avatarCheck.checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'rate_limited',
    });
  });
});
