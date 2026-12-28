import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type AnalyzedMove,
  type PositionAnalysis,
  createPositionAnalyzer,
} from '@/lib/engines/stockfish/create-position-analyzer';

import { usePuzzleSolutionMoves } from '../_hooks/use-puzzle-solution-moves';
import { useSolutionEngine } from '../_hooks/use-solution-engine';
import { SolutionEngineAssist } from './SolutionEngineAssist';

vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(' ')}` : key,
}));
vi.mock('@/app/_components');
vi.mock('@/lib/engines/stockfish/create-position-analyzer', () => ({
  createPositionAnalyzer: vi.fn(),
}));

const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const move = (san: string, score: number) =>
  ({ san, score, depth: 18, continuation: ['e5'] }) as AnalyzedMove;

const analyze = vi.fn();
const destroy = vi.fn();

function answer(byTurn: { w: PositionAnalysis; b: PositionAnalysis }) {
  analyze.mockImplementation(async (fen: string) => ({
    ok: true,
    value: fen.includes(' w ') ? byTurn.w : byTurn.b,
  }));
}

function Harness({ readOnly = false }: { readOnly?: boolean }) {
  const solution = usePuzzleSolutionMoves({
    baseFen: FEN,
    moveSubmitLabels: {
      positionInvalid: '',
      invalidMove: 'invalid',
      lineEnded: { checkmate: '', noMoves: '', full: '' },
    },
  });
  const engine = useSolutionEngine({
    baseFen: FEN,
    moves: solution.moves,
    viewedFen: solution.viewedFen,
  });
  return (
    <>
      <output>{solution.moves.join(' ')}</output>
      <SolutionEngineAssist engine={engine} solution={solution} readOnly={readOnly} />
    </>
  );
}

const turnOn = () => act(async () => void fireEvent.click(screen.getByRole('switch')));
const press = (name: RegExp | string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => {
  analyze.mockReset();
  destroy.mockReset();
  vi.mocked(createPositionAnalyzer).mockReset().mockReturnValue({ analyze, destroy });
});

describe('SolutionEngineAssist', () => {
  it('starts no engine until it is turned on, and ends it when turned off', async () => {
    answer({ w: [move('e4', 30)], b: [move('e5', 30)] });
    render(<Harness />);
    expect(createPositionAnalyzer).not.toHaveBeenCalled();

    await turnOn();
    expect(screen.getByRole('button', { name: 'addMove e4 +0.3' })).toBeTruthy();

    await turnOn();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^addMove/ })).toBeNull();
  });

  it('adds the pressed candidate and moves on to the next position', async () => {
    answer({ w: [move('e4', 30)], b: [move('c5', 25)] });
    render(<Harness />);
    await turnOn();
    await press(/^addMove e4/);

    expect(screen.getByText('e4', { selector: 'output' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^addMove c5/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^addMove e4/ })).toBeNull();
  });

  it('only shows the candidates while no move can be added', async () => {
    answer({ w: [move('e4', 30)], b: [] });
    render(<Harness readOnly />);
    await turnOn();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^addMove/ }).disabled).toBe(true);
  });

  it('reviews the solution, and drops the review once the line changes', async () => {
    answer({ w: [move('e4', 30), move('d4', 28)], b: [move('e5', 30)] });
    render(<Harness />);
    await turnOn();
    await press(/^addMove e4/);
    await press('review');
    expect(screen.getByText('alsoWorks 1 e4 d4')).toBeTruthy();

    await press(/^addMove e5/);
    expect(screen.queryByText(/^alsoWorks/)).toBeNull();
  });

  it('offers another try when the engine fails', async () => {
    analyze.mockResolvedValueOnce({ ok: false, error: { kind: 'failed', cause: null } });
    analyze.mockResolvedValue({ ok: true, value: [move('e4', 30)] });
    render(<Harness />);
    await turnOn();
    expect(screen.getByRole('alert').textContent).toContain('failed');
    await press('retry');
    expect(screen.getByRole('button', { name: /^addMove e4/ })).toBeTruthy();
  });
});
