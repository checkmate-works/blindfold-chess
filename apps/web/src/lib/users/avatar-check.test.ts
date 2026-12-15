import * as Sentry from '@sentry/nextjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkRateLimit, countActionEventsInWindow } from '@/lib/security/rate-limit';

import {
  AVATAR_CHECK_DAILY_BUDGET,
  AVATAR_CHECK_MIN_CONFIDENCE,
  AvatarCheckBudgetExhaustedError,
  checkAvatarImage,
} from './avatar-check';

const mockSend = vi.fn();

vi.mock('@aws-sdk/client-rekognition', () => ({
  RekognitionClient: vi.fn(function RekognitionClient() {
    return { send: mockSend };
  }),
  DetectModerationLabelsCommand: vi.fn(function DetectModerationLabelsCommand(
    this: { input: unknown },
    input: unknown
  ) {
    this.input = input;
  }),
}));

vi.mock('@sentry/nextjs');

// The real configs, with the two database reads replaced. `@/lib/db` is
// mocked too because loading the real rate-limit module pulls it in.
vi.mock('@/lib/db', () => ({ db: {}, rateLimitEvents: {} }));
vi.mock('@/lib/security/rate-limit', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/security/rate-limit')>()),
  checkRateLimit: vi.fn(),
  countActionEventsInWindow: vi.fn(),
}));

const JPEG = Buffer.from('jpeg-bytes');
const MEMBER = { userId: 'user-1' };

function configure() {
  vi.stubEnv('AVATAR_CHECK_AWS_ACCESS_KEY_ID', 'key-id');
  vi.stubEnv('AVATAR_CHECK_AWS_SECRET_ACCESS_KEY', 'secret');
  vi.stubEnv('AVATAR_CHECK_AWS_REGION', 'us-east-1');
}

function sentInput() {
  return mockSend.mock.calls[0][0].input as { Image: { Bytes: Buffer }; MinConfidence: number };
}

function sentryMessages(): string[] {
  return vi.mocked(Sentry.captureMessage).mock.calls.map(([message]) => message as string);
}

beforeEach(() => {
  configure();
  vi.mocked(countActionEventsInWindow).mockResolvedValue(0);
  vi.mocked(checkRateLimit).mockResolvedValue({ success: true });
  mockSend.mockResolvedValue({ ModerationLabels: [] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('checkAvatarImage', () => {
  it('passes an image the service returns no labels for', async () => {
    await expect(checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({ verdict: 'passed' });
  });

  it('sends the given JPEG bytes with the minimum confidence', async () => {
    await checkAvatarImage(JPEG, MEMBER);

    expect(sentInput()).toEqual({
      Image: { Bytes: JPEG },
      MinConfidence: AVATAR_CHECK_MIN_CONFIDENCE,
    });
  });

  it('gives up on the service call after a timeout', async () => {
    await checkAvatarImage(JPEG, MEMBER);

    const options = mockSend.mock.calls[0][1] as { abortSignal: AbortSignal };
    expect(options.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('flags an image whose label is listed, naming the label', async () => {
    mockSend.mockResolvedValue({
      ModerationLabels: [{ Name: 'Hate Symbols', ParentName: '', Confidence: 91 }],
    });

    await expect(checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
      verdict: 'flagged',
      labels: ['Hate Symbols'],
    });
  });

  it('flags an image whose label sits under a listed parent, naming the parent once', async () => {
    mockSend.mockResolvedValue({
      ModerationLabels: [
        { Name: 'Exposed Female Genitalia', ParentName: 'Explicit Nudity', Confidence: 88 },
        { Name: 'Exposed Male Genitalia', ParentName: 'Explicit Nudity', Confidence: 70 },
      ],
    });

    await expect(checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({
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
      mockSend.mockResolvedValue({ ModerationLabels: [{ Name, ParentName, Confidence: 95 }] });

      await expect(checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({ verdict: 'passed' });
    }
  );

  it('lets a service failure propagate so the caller refuses the upload', async () => {
    mockSend.mockRejectedValue(new Error('ThrottlingException'));

    await expect(checkAvatarImage(JPEG, MEMBER)).rejects.toThrow('ThrottlingException');
  });

  describe('when a credential is missing', () => {
    it.each([
      'AVATAR_CHECK_AWS_ACCESS_KEY_ID',
      'AVATAR_CHECK_AWS_SECRET_ACCESS_KEY',
      'AVATAR_CHECK_AWS_REGION',
    ])(
      'returns unconfigured without calling the service or spending a limit when %s is unset',
      async (name) => {
        vi.stubEnv(name, '');

        await expect(checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({ verdict: 'unconfigured' });
        expect(mockSend).not.toHaveBeenCalled();
        expect(checkRateLimit).not.toHaveBeenCalled();
        expect(countActionEventsInWindow).not.toHaveBeenCalled();
      }
    );

    it('warns in Sentry on the production deployment', async () => {
      vi.stubEnv('AVATAR_CHECK_AWS_REGION', '');
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('VERCEL_ENV', 'production');

      await checkAvatarImage(JPEG, MEMBER);

      expect(Sentry.captureMessage).toHaveBeenCalledWith('avatar-check-unconfigured', {
        level: 'warning',
        extra: { missing: ['AVATAR_CHECK_AWS_REGION'] },
      });
    });

    it('stays quiet on a Preview deployment, where checking is off on purpose', async () => {
      vi.stubEnv('AVATAR_CHECK_AWS_REGION', '');
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('VERCEL_ENV', 'preview');

      await checkAvatarImage(JPEG, MEMBER);

      expect(Sentry.captureMessage).not.toHaveBeenCalled();
    });

    it('stays quiet in local development', async () => {
      vi.stubEnv('AVATAR_CHECK_AWS_REGION', '');
      vi.stubEnv('NODE_ENV', 'development');

      await checkAvatarImage(JPEG, MEMBER);

      expect(Sentry.captureMessage).not.toHaveBeenCalled();
    });
  });

  describe('per-member limit', () => {
    it('spends one check_avatar event from the member before calling the service', async () => {
      await checkAvatarImage(JPEG, MEMBER);

      expect(checkRateLimit).toHaveBeenCalledWith('user-1', {
        action: 'check_avatar',
        maxAttempts: 20,
        windowMs: 86_400_000,
      });
      expect(vi.mocked(checkRateLimit).mock.invocationCallOrder[0]).toBeLessThan(
        mockSend.mock.invocationCallOrder[0]
      );
    });

    it('returns rate_limited without calling the service once the member is over the limit', async () => {
      vi.mocked(checkRateLimit).mockResolvedValue({ error: 'rateLimited' });

      await expect(checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({ verdict: 'rate_limited' });
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('does not apply to the cron, which records no event', async () => {
      await expect(checkAvatarImage(JPEG, 'cron')).resolves.toEqual({ verdict: 'passed' });
      expect(checkRateLimit).not.toHaveBeenCalled();
    });
  });

  describe('site-wide daily budget', () => {
    it('throws without calling the service or spending the member limit once the budget is spent', async () => {
      vi.mocked(countActionEventsInWindow).mockResolvedValue(AVATAR_CHECK_DAILY_BUDGET);

      await expect(checkAvatarImage(JPEG, MEMBER)).rejects.toBeInstanceOf(
        AvatarCheckBudgetExhaustedError
      );
      expect(mockSend).not.toHaveBeenCalled();
      expect(checkRateLimit).not.toHaveBeenCalled();
      expect(sentryMessages()).toEqual(['avatar-check-budget-exhausted']);
      expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it('applies to the cron too', async () => {
      vi.mocked(countActionEventsInWindow).mockResolvedValue(AVATAR_CHECK_DAILY_BUDGET + 3);

      await expect(checkAvatarImage(JPEG, 'cron')).rejects.toBeInstanceOf(
        AvatarCheckBudgetExhaustedError
      );
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('counts check_avatar events across all members over 24 hours', async () => {
      vi.mocked(countActionEventsInWindow).mockResolvedValue(AVATAR_CHECK_DAILY_BUDGET - 1);

      await expect(checkAvatarImage(JPEG, MEMBER)).resolves.toEqual({ verdict: 'passed' });
      expect(countActionEventsInWindow).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'check_avatar', windowMs: 86_400_000 })
      );
    });
  });
});
