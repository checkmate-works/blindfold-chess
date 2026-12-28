import type { UciMessageChannel } from '@blindfold-chess/features/ai-game/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPositionAnalyzer } from './create-position-analyzer';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

/** Engines that shake hands by themselves; the test plays their searches. */
function setup() {
  const channels: { reply: (message: string) => void; fail: () => void; sent: string[] }[] = [];
  const createChannel = (): UciMessageChannel => {
    const messages = new Set<(message: string) => void>();
    const errors = new Set<(error: Error) => void>();
    const reply = (message: string) => messages.forEach((h) => h(message));
    const sent: string[] = [];
    channels.push({ reply, sent, fail: () => errors.forEach((h) => h(new Error('crashed'))) });
    return {
      send(command) {
        sent.push(command);
        if (command === 'uci') queueMicrotask(() => reply('uciok'));
        if (command === 'isready') queueMicrotask(() => reply('readyok'));
      },
      onMessage(handler) {
        messages.add(handler);
        return () => messages.delete(handler);
      },
      onError(handler) {
        errors.add(handler);
        return () => errors.delete(handler);
      },
      terminate() {},
    };
  };
  const searches = (index = 0) => (channels[index]?.sent ?? []).filter((c) => c.startsWith('go'));
  return { analyzer: createPositionAnalyzer(createChannel), channels, searches };
}

const signal = () => new AbortController().signal;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('createPositionAnalyzer', () => {
  it('gives candidates in SAN and answers the same position again without a search', async () => {
    const { analyzer, channels, searches } = setup();
    const first = analyzer.analyze(START, { signal: signal() });
    await vi.waitFor(() => expect(searches()).toHaveLength(1));
    channels[0]!.reply('info depth 18 multipv 1 score cp 31 pv e2e4 e7e5 g1f3');
    channels[0]!.reply('bestmove e2e4');

    const expected = {
      ok: true,
      value: [
        { san: 'e4', from: 'e2', to: 'e4', continuation: ['e5', 'Nf3'], depth: 18, score: 31 },
      ],
    };
    expect(await first).toEqual(expected);
    expect(await analyzer.analyze(START, { signal: signal() })).toEqual(expected);
    expect(searches()).toHaveLength(1);
    expect(channels[0]!.sent).toContain('setoption name Skill Level value 20');
  });

  it('starts the next search only when the aborted one has stopped', async () => {
    const { analyzer, channels, searches } = setup();
    const controller = new AbortController();
    const first = analyzer.analyze(START, { signal: controller.signal });
    await vi.waitFor(() => expect(searches()).toHaveLength(1));
    const second = analyzer.analyze(AFTER_E4, { signal: signal() });

    controller.abort();
    expect(channels[0]!.sent.at(-1)).toBe('stop');
    expect(searches()).toHaveLength(1);
    channels[0]!.reply('bestmove e2e4');
    expect(await first).toEqual({ ok: false, error: { kind: 'aborted' } });

    await vi.waitFor(() => expect(searches()).toHaveLength(2));
    channels[0]!.reply('info depth 18 multipv 1 score cp -30 pv c7c5');
    channels[0]!.reply('bestmove c7c5');
    expect(await second).toMatchObject({ ok: true, value: [{ san: 'c5', score: 30 }] });
  });

  it('replaces the engine after a crash', async () => {
    const { analyzer, channels, searches } = setup();
    const crashed = analyzer.analyze(START, { signal: signal() });
    await vi.waitFor(() => expect(searches()).toHaveLength(1));
    channels[0]!.fail();
    expect(await crashed).toMatchObject({ ok: false, error: { kind: 'failed' } });

    const again = analyzer.analyze(START, { signal: signal() });
    await vi.waitFor(() => expect(searches(1)).toHaveLength(1));
    channels[1]!.reply('info depth 18 multipv 1 score cp 31 pv e2e4');
    channels[1]!.reply('bestmove e2e4');
    expect(await again).toMatchObject({ ok: true });
  });

  it.each([
    ['checkmate', '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', { ok: true, value: 'checkmate' }],
    ['stalemate', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', { ok: true, value: 'draw' }],
    [
      'a king that could be taken',
      '7k/6Q1/6K1/8/8/8/8/8 w - - 0 1',
      { ok: false, error: { kind: 'unanalyzable' } },
    ],
  ])('never hands %s to the engine', async (_name, fen, expected) => {
    const { analyzer, channels } = setup();
    expect(await analyzer.analyze(fen, { signal: signal() })).toEqual(expected);
    expect(channels).toHaveLength(0);
  });
});
