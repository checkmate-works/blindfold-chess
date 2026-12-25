import type { GuardrailAssessment } from '@aws-sdk/client-bedrock-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The module under test keeps its Bedrock client between calls, so every
// test loads a fresh copy (`vi.resetModules` in `beforeEach`). The mocks are
// hoisted so that each fresh copy is wired to these same functions.
const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  BedrockRuntimeClient: vi.fn(),
  awsCredentialsProvider: vi.fn(),
  reserveTextCheckUnits: vi.fn(),
}));

vi.mock('@aws-sdk/client-bedrock-runtime', () => ({
  BedrockRuntimeClient: mocks.BedrockRuntimeClient,
  ApplyGuardrailCommand: vi.fn(function ApplyGuardrailCommand(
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

// The real unit count, with the reservation (a database write) replaced.
vi.mock('./text-check-budget', async (importActual) => ({
  ...(await importActual<typeof import('./text-check-budget')>()),
  reserveTextCheckUnits: mocks.reserveTextCheckUnits,
}));
vi.mock('@/lib/db', () => ({ db: {}, textCheckUsage: {} }));

const ROLE_ARN = 'arn:aws:iam::000000000000:role/blindfold-chess-app-text-check';

let textCheck: typeof import('./text-check');
let Sentry: typeof import('@sentry/nextjs');

/** A production deployment on Vercel, with the service configured. */
function useService() {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('TEXT_CHECK_AWS_ROLE_ARN', ROLE_ARN);
  vi.stubEnv('TEXT_CHECK_AWS_REGION', 'us-east-1');
  vi.stubEnv('TEXT_CHECK_GUARDRAIL_ID', 'gr-123');
  vi.stubEnv('TEXT_CHECK_GUARDRAIL_VERSION', '1');
}

/** Local development: no AWS configuration at all. */
function useStub() {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VERCEL_ENV', undefined);
  vi.stubEnv('TEXT_CHECK_AWS_ROLE_ARN', undefined);
  vi.stubEnv('TEXT_CHECK_AWS_REGION', undefined);
  vi.stubEnv('TEXT_CHECK_GUARDRAIL_ID', undefined);
  vi.stubEnv('TEXT_CHECK_GUARDRAIL_VERSION', undefined);
}

type Filter = { type: string; confidence: string };

function assessed(...filters: Filter[]): GuardrailAssessment[] {
  return [{ contentPolicy: { filters } } as unknown as GuardrailAssessment];
}

function sentryMessages(): string[] {
  return vi.mocked(Sentry.captureMessage).mock.calls.map(([message]) => message as string);
}

beforeEach(async () => {
  vi.resetModules();
  textCheck = await import('./text-check');
  Sentry = await import('@sentry/nextjs');

  mocks.BedrockRuntimeClient.mockImplementation(function BedrockRuntimeClient() {
    return { send: mocks.send };
  });
  mocks.awsCredentialsProvider.mockImplementation(({ roleArn }: { roleArn: string }) =>
    Object.assign(async () => ({}), { roleArn })
  );
  mocks.reserveTextCheckUnits.mockResolvedValue(true);
  mocks.send.mockResolvedValue({ assessments: [] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('checkText against the service', () => {
  beforeEach(useService);

  it('sends the text as input, asks for every filter, and reserves its units first', async () => {
    const text = 'a'.repeat(1001);
    await expect(textCheck.checkText(text)).resolves.toEqual({ verdict: 'passed' });

    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledWith(2);
    expect(mocks.reserveTextCheckUnits.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.send.mock.invocationCallOrder[0]
    );
    expect(mocks.send.mock.calls[0][0].input).toEqual({
      guardrailIdentifier: 'gr-123',
      guardrailVersion: '1',
      source: 'INPUT',
      outputScope: 'FULL',
      content: [{ text: { text } }],
    });
    expect(mocks.BedrockRuntimeClient).toHaveBeenCalledWith(
      expect.objectContaining({ region: 'us-east-1' })
    );
    expect(mocks.awsCredentialsProvider).toHaveBeenCalledWith({ roleArn: ROLE_ARN });
  });

  it('throws the budget error without calling the service when the budget is spent', async () => {
    mocks.reserveTextCheckUnits.mockResolvedValue(false);
    await expect(textCheck.checkText('hello')).rejects.toBeInstanceOf(
      textCheck.TextCheckBudgetExhaustedError
    );
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.BedrockRuntimeClient).not.toHaveBeenCalled();
  });

  it('returns the flagged categories from the response', async () => {
    mocks.send.mockResolvedValue({
      assessments: assessed({ type: 'INSULTS', confidence: 'HIGH' }),
    });
    await expect(textCheck.checkText('hello')).resolves.toEqual({
      verdict: 'flagged',
      categories: ['INSULTS'],
    });
  });

  it('passes when the response carries no assessments', async () => {
    mocks.send.mockResolvedValue({});
    await expect(textCheck.checkText('hello')).resolves.toEqual({ verdict: 'passed' });
  });

  it('reuses the client while the role and region stay the same', async () => {
    await textCheck.checkText('one');
    await textCheck.checkText('two');
    expect(mocks.BedrockRuntimeClient).toHaveBeenCalledTimes(1);

    vi.stubEnv('TEXT_CHECK_AWS_REGION', 'us-west-2');
    await textCheck.checkText('three');
    expect(mocks.BedrockRuntimeClient).toHaveBeenCalledTimes(2);
  });

  it('throws when the service fails, and keeps the reservation', async () => {
    mocks.send.mockRejectedValue(new Error('ThrottlingException'));
    await expect(textCheck.checkText('hello')).rejects.toThrow('ThrottlingException');
    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledTimes(1);
  });

  it('gives up after 5 seconds', async () => {
    vi.useFakeTimers();
    mocks.send.mockImplementation(() => new Promise(() => {}));
    const result = textCheck.checkText('hello');
    const assertion = expect(result).rejects.toThrow('text check timed out after 5000 ms');

    await vi.advanceTimersByTimeAsync(4_999);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
  });

  it('does not read TEXT_CHECK_STUB', async () => {
    vi.stubEnv('TEXT_CHECK_STUB', 'flagged');
    await expect(textCheck.checkText('hello')).resolves.toEqual({ verdict: 'passed' });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it.each([
    'TEXT_CHECK_AWS_ROLE_ARN',
    'TEXT_CHECK_AWS_REGION',
    'TEXT_CHECK_GUARDRAIL_ID',
    'TEXT_CHECK_GUARDRAIL_VERSION',
  ])('is unconfigured without %s: warns with the name only and reserves nothing', async (name) => {
    vi.stubEnv(name, '');
    vi.stubEnv('TEXT_CHECK_STUB', 'passed');

    await expect(textCheck.checkText('hello')).resolves.toEqual({ verdict: 'unconfigured' });

    expect(mocks.reserveTextCheckUnits).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(sentryMessages()).toEqual(['text-check-unconfigured']);
    expect(vi.mocked(Sentry.captureMessage).mock.calls[0][1]).toEqual({
      level: 'warning',
      extra: { missing: [name] },
    });
  });
});

describe('checkText with the stub', () => {
  beforeEach(useStub);

  it('reserves the units exactly as the service would', async () => {
    await textCheck.checkText('a'.repeat(2500));
    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledWith(3);
  });

  it('throws the budget error when the budget is spent', async () => {
    mocks.reserveTextCheckUnits.mockResolvedValue(false);
    await expect(textCheck.checkText('hello')).rejects.toBeInstanceOf(
      textCheck.TextCheckBudgetExhaustedError
    );
  });

  it.each([
    [undefined, { verdict: 'passed' }],
    ['', { verdict: 'passed' }],
    ['passed', { verdict: 'passed' }],
    ['flagged', { verdict: 'flagged', categories: ['INSULTS'] }],
  ])('answers TEXT_CHECK_STUB=%s with %o and never calls AWS', async (value, expected) => {
    vi.stubEnv('TEXT_CHECK_STUB', value);
    await expect(textCheck.checkText('hello')).resolves.toEqual(expected);
    expect(mocks.BedrockRuntimeClient).not.toHaveBeenCalled();
    expect(mocks.awsCredentialsProvider).not.toHaveBeenCalled();
  });

  it('throws for TEXT_CHECK_STUB=unavailable', async () => {
    vi.stubEnv('TEXT_CHECK_STUB', 'unavailable');
    await expect(textCheck.checkText('hello')).rejects.toThrow('unavailable');
  });

  it('throws for an unknown TEXT_CHECK_STUB value, so a typo does not pass every text', async () => {
    vi.stubEnv('TEXT_CHECK_STUB', 'pased');
    await expect(textCheck.checkText('hello')).rejects.toThrow('TEXT_CHECK_STUB is "pased"');
  });

  it('is used on a Preview deployment even with a production build', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('TEXT_CHECK_STUB', 'flagged');
    await expect(textCheck.checkText('hello')).resolves.toEqual({
      verdict: 'flagged',
      categories: ['INSULTS'],
    });
    expect(sentryMessages()).toEqual([]);
  });
});

describe('textCheckVerdict', () => {
  it.each([
    [{ type: 'INSULTS', confidence: 'LOW' }, { verdict: 'passed' }],
    [
      { type: 'INSULTS', confidence: 'MEDIUM' },
      { verdict: 'flagged', categories: ['INSULTS'] },
    ],
    [{ type: 'SEXUAL', confidence: 'LOW' }, { verdict: 'passed' }],
    [
      { type: 'SEXUAL', confidence: 'MEDIUM' },
      { verdict: 'flagged', categories: ['SEXUAL'] },
    ],
    [{ type: 'HATE', confidence: 'MEDIUM' }, { verdict: 'passed' }],
    [
      { type: 'HATE', confidence: 'HIGH' },
      { verdict: 'flagged', categories: ['HATE'] },
    ],
    [{ type: 'MISCONDUCT', confidence: 'MEDIUM' }, { verdict: 'passed' }],
    [
      { type: 'MISCONDUCT', confidence: 'HIGH' },
      { verdict: 'flagged', categories: ['MISCONDUCT'] },
    ],
    [{ type: 'VIOLENCE', confidence: 'HIGH' }, { verdict: 'passed' }],
    [{ type: 'PROMPT_ATTACK', confidence: 'HIGH' }, { verdict: 'passed' }],
    [{ type: 'INSULTS', confidence: 'NONE' }, { verdict: 'passed' }],
  ])('%o gives %o', (filter, expected) => {
    expect(textCheck.textCheckVerdict(assessed(filter))).toEqual(expected);
  });

  it('returns every category that reached its threshold, in a fixed order', () => {
    expect(
      textCheck.textCheckVerdict(
        assessed(
          { type: 'MISCONDUCT', confidence: 'HIGH' },
          { type: 'VIOLENCE', confidence: 'HIGH' },
          { type: 'INSULTS', confidence: 'MEDIUM' },
          { type: 'HATE', confidence: 'HIGH' }
        )
      )
    ).toEqual({ verdict: 'flagged', categories: ['HATE', 'INSULTS', 'MISCONDUCT'] });
  });

  it('takes each category’s highest confidence across assessments', () => {
    expect(
      textCheck.textCheckVerdict([
        ...assessed({ type: 'HATE', confidence: 'LOW' }),
        ...assessed({ type: 'HATE', confidence: 'HIGH' }),
        ...assessed({ type: 'HATE', confidence: 'MEDIUM' }),
      ])
    ).toEqual({ verdict: 'flagged', categories: ['HATE'] });
  });

  it('passes when there are no assessments or no content policy in them', () => {
    expect(textCheck.textCheckVerdict(undefined)).toEqual({ verdict: 'passed' });
    expect(textCheck.textCheckVerdict([])).toEqual({ verdict: 'passed' });
    expect(textCheck.textCheckVerdict([{} as GuardrailAssessment])).toEqual({
      verdict: 'passed',
    });
  });

  it('never flags for VIOLENCE, which the evaluation found flags chess idiom', () => {
    expect(textCheck.TEXT_CHECK_FLAGS_FROM.VIOLENCE).toBeNull();
  });
});

describe('splitTextForCheck', () => {
  it('returns a text within the limit as one piece', () => {
    expect(textCheck.splitTextForCheck('hello', 10)).toEqual(['hello']);
    expect(textCheck.splitTextForCheck('a'.repeat(10), 10)).toEqual(['a'.repeat(10)]);
    expect(textCheck.splitTextForCheck('', 10)).toEqual(['']);
  });

  it('cuts after the last paragraph break in the second half of a piece', () => {
    const text = 'aaaaaa\n\nbbbbbbbb\n\ncc\nddd';
    expect(textCheck.splitTextForCheck(text, 20)).toEqual(['aaaaaa\n\nbbbbbbbb\n\n', 'cc\nddd']);
  });

  it('cuts at a paragraph break that ends exactly at the limit', () => {
    const text = `${'a'.repeat(8)}\n\n${'b'.repeat(5)}`;
    expect(textCheck.splitTextForCheck(text, 10)).toEqual([`${'a'.repeat(8)}\n\n`, 'bbbbb']);
  });

  it('cuts after a line break when no paragraph break is in the second half', () => {
    const text = 'a\n\nbbbbbbbbb\ncccccccc';
    expect(textCheck.splitTextForCheck(text, 16)).toEqual(['a\n\nbbbbbbbbb\n', 'cccccccc']);
  });

  it('cuts a line longer than the limit at the limit', () => {
    expect(textCheck.splitTextForCheck('a'.repeat(25), 10)).toEqual([
      'a'.repeat(10),
      'a'.repeat(10),
      'a'.repeat(5),
    ]);
  });

  it('does not cut between the halves of a surrogate pair', () => {
    const text = `${'a'.repeat(9)}😀${'b'.repeat(5)}`;
    expect(textCheck.splitTextForCheck(text, 10)).toEqual(['a'.repeat(9), '😀bbbbb']);
  });

  it('ignores a break in the first half, so that no piece is tiny', () => {
    const text = `a\n${'b'.repeat(30)}`;
    const pieces = textCheck.splitTextForCheck(text, 10);
    expect(pieces[0]).toBe('a\nbbbbbbbb');
    expect(pieces.slice(0, -1).every((piece) => piece.length > 5)).toBe(true);
  });

  it('keeps every character, in order, within the limit, for a long article', () => {
    const paragraph = `${'word '.repeat(137)}\n\n`;
    const text = paragraph.repeat(73).slice(0, 50_416);
    const pieces = textCheck.splitTextForCheck(text);

    expect(pieces.join('')).toBe(text);
    expect(pieces).toHaveLength(3);
    expect(pieces.every((piece) => piece.length <= 25_000)).toBe(true);
    expect(pieces.slice(0, -1).every((piece) => piece.endsWith('\n\n'))).toBe(true);
  });
});

describe('checkLongText against the service', () => {
  beforeEach(useService);

  /** Three pieces: 25,000 + 25,000 + 416 characters, with no line break to cut at. */
  const LONG_TEXT = 'a'.repeat(50_416);

  it('judges a text within one piece exactly as checkText does', async () => {
    const text = 'a'.repeat(25_000);
    await expect(textCheck.checkLongText(text)).resolves.toEqual({ verdict: 'passed' });

    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledTimes(1);
    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledWith(25);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0][0].input.content).toEqual([{ text: { text } }]);
  });

  it('reserves the units of every piece once, before the first call', async () => {
    await expect(textCheck.checkLongText(LONG_TEXT)).resolves.toEqual({ verdict: 'passed' });

    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledTimes(1);
    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledWith(25 + 25 + 1);
    expect(mocks.reserveTextCheckUnits.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.send.mock.invocationCallOrder[0]
    );
  });

  it('sends the pieces in order, one call each, and passes when all pass', async () => {
    await expect(textCheck.checkLongText(LONG_TEXT)).resolves.toEqual({ verdict: 'passed' });

    const sent = mocks.send.mock.calls.map(
      ([command]) => command.input.content[0].text.text as string
    );
    expect(sent.map((piece) => piece.length)).toEqual([25_000, 25_000, 416]);
    expect(sent.join('')).toBe(LONG_TEXT);
  });

  it('calls the service for nothing when the budget cannot cover the whole text', async () => {
    mocks.reserveTextCheckUnits.mockResolvedValue(false);

    await expect(textCheck.checkLongText(LONG_TEXT)).rejects.toBeInstanceOf(
      textCheck.TextCheckBudgetExhaustedError
    );
    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledTimes(1);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('stops at the first flagged piece and returns its categories', async () => {
    mocks.send
      .mockResolvedValueOnce({ assessments: [] })
      .mockResolvedValueOnce({ assessments: assessed({ type: 'HATE', confidence: 'HIGH' }) });

    await expect(textCheck.checkLongText(LONG_TEXT)).resolves.toEqual({
      verdict: 'flagged',
      categories: ['HATE'],
    });
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it('throws when a piece fails, returning no verdict for the pieces that passed', async () => {
    mocks.send
      .mockResolvedValueOnce({ assessments: [] })
      .mockRejectedValueOnce(new Error('ThrottlingException'));

    await expect(textCheck.checkLongText(LONG_TEXT)).rejects.toThrow('ThrottlingException');
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledTimes(1);
  });

  it('gives a piece 15 seconds', async () => {
    vi.useFakeTimers();
    mocks.send.mockImplementation(() => new Promise(() => {}));
    const assertion = expect(textCheck.checkLongText(LONG_TEXT)).rejects.toThrow(
      'text check timed out after 15000 ms'
    );

    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
  });

  it('is unconfigured without a setting, and reserves nothing', async () => {
    vi.stubEnv('TEXT_CHECK_GUARDRAIL_ID', '');

    await expect(textCheck.checkLongText(LONG_TEXT)).resolves.toEqual({ verdict: 'unconfigured' });
    expect(mocks.reserveTextCheckUnits).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

describe('checkLongText with the stub', () => {
  beforeEach(useStub);

  it('reserves every piece and answers from TEXT_CHECK_STUB', async () => {
    vi.stubEnv('TEXT_CHECK_STUB', 'flagged');

    await expect(textCheck.checkLongText('a'.repeat(50_416))).resolves.toEqual({
      verdict: 'flagged',
      categories: ['INSULTS'],
    });
    expect(mocks.reserveTextCheckUnits).toHaveBeenCalledWith(51);
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
