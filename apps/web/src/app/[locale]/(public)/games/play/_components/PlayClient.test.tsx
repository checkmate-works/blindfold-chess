import { act, cleanup, render, screen } from '@testing-library/react';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Locale } from '@/app/[locale]/_lib/types';

import { FINISH_MODAL_AUTO_OPEN_DELAY_MS } from '../_hooks/use-finish-modal';
import { PlayClient } from './PlayClient';

// ---------------------------------------------------------------------------
// Characterization test. Pins the observable behaviour of PlayClient that the
// finished-game navigation extraction touches: which panel renders for each
// game state (skeleton / in-progress / finished), the redirect-to-result
// effect, the not-found short-circuit, and the auth-gated recall.
// ---------------------------------------------------------------------------

const replace = vi.fn();
const push = vi.fn();
const prefetch = vi.fn();
let finishedParam: string | null;
const notFoundSpy = vi.fn();

let guardAction: Mock;
let isAuthModalOpen: boolean;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push, prefetch }),
  useSearchParams: () => ({
    get: (k: string) => (k === 'finished' ? finishedParam : null),
    size: 0,
    toString: () => '',
  }),
  usePathname: () => '/en/games/play',
  notFound: () => notFoundSpy(),
}));

vi.mock('@/app/[locale]/_hooks/use-auth-guard', () => ({
  useAuthGuard: () => ({
    guardAction,
    isModalOpen: isAuthModalOpen,
    closeModal: vi.fn(),
  }),
}));

vi.mock('../_hooks', () => ({
  useBoardFlip: () => ({ effectiveFlipped: false, toggleFlip: vi.fn() }),
  useConfirmationDialogs: () => ({
    restart: { openWithPosition: vi.fn() },
    resign: {},
    undo: {},
  }),
  useMoveNavigation: () => ({
    currentPosition: -1,
    displayFen: null,
    navigateToPosition: vi.fn(),
    navigateToStart: vi.fn(),
    navigatePrevious: vi.fn(),
    navigateNext: vi.fn(),
    navigateToEnd: vi.fn(),
    resetNavigation: vi.fn(),
  }),
}));

vi.mock('../_hooks/use-peek-state', () => ({
  usePeekState: () => ({ boardMasked: false, handleRevealBoard: vi.fn(), remask: vi.fn() }),
}));

vi.mock('../_hooks/use-play-client-preferences', () => ({
  usePlayClientPreferences: () => ({
    preferences: { boardVisibility: 'always', highlightLastMove: true },
    updatePreferences: vi.fn(),
    skeletonMode: 'text',
    skeletonHasModeSwitch: false,
  }),
}));

vi.mock('./AiReplyChip', () => ({
  AiReplyChip: () => <div data-testid="ai-reply-chip" />,
  useAiReplyChip: () => ({ active: false, thinking: false }),
}));

vi.mock('./BoardSettingsButton', () => ({ BoardSettingsButton: () => <div /> }));
vi.mock('./InlineBoardView', () => ({ InlineBoardView: () => <div data-testid="inline-board" /> }));
vi.mock('./MoveInputSkeleton', () => ({
  MoveInputSkeleton: () => <div data-testid="input-skeleton" />,
}));
vi.mock('./MovesPanel', () => ({ MovesPanel: () => <div data-testid="moves-panel" /> }));
vi.mock('./MovesPanelSkeleton', () => ({
  MovesPanelSkeleton: () => <div data-testid="moves-panel-skeleton" />,
}));
vi.mock('./PlayClientModals', () => ({ PlayClientModals: () => <div data-testid="modals" /> }));
// A finished game now reuses GameInProgressPanel in `finished` mode rather than
// a separate FinishedGamePanel, so the mock reports which mode it was rendered
// in via a distinct testid.
vi.mock('./GameInProgressPanel', () => ({
  GameInProgressPanel: (props: { finished?: boolean }) => (
    <div data-testid={props.finished ? 'finished-panel' : 'in-progress-panel'} />
  ),
}));
vi.mock('./skeletons', () => ({
  ActionRowSkeleton: () => <div data-testid="action-skeleton" />,
  AlwaysVisibleBoardSkeleton: () => <div data-testid="board-skeleton" />,
  IconButtonSkeleton: () => <div />,
  TextLinkSkeleton: () => <div />,
}));
// Cuts the AuthContext → getSessionUser → server-only import chain that
// PlayClient (which reads the session for the result report) and the guest
// hook would otherwise drag into this client test. Signed out: the report is
// not what these tests are about.
vi.mock('@/app/[locale]/_contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, isProvisional: false, isLoading: false }),
}));
vi.mock('../_hooks/use-guest-promotion', () => ({
  useGuestPromotion: () => null,
}));
// The game-finished modal is exercised via its two navigating cards.
vi.mock('./GameFinishModal', () => ({
  GameFinishModal: (props: {
    isOpen: boolean;
    onReview: () => void;
    onRecall: () => void;
    onShare?: () => void;
  }) =>
    props.isOpen ? (
      <div data-testid="finish-modal">
        <button type="button" data-testid="finish-review" onClick={props.onReview}>
          review
        </button>
        <button type="button" data-testid="finish-recall" onClick={props.onRecall}>
          recall
        </button>
        {props.onShare && <button data-testid="finish-share" />}
      </div>
    ) : null,
}));
vi.mock('@/app/[locale]/_components/AuthPromptModal', () => ({
  AuthPromptModal: () => <div data-testid="auth-modal" />,
}));
// The on-finish Exp grant is a server action; stub it so the effect is inert.
vi.mock('../result/_actions/save-game-result', () => ({
  saveGameResult: vi.fn(() => Promise.resolve({ success: true })),
}));

type GameSessionArg = Parameters<typeof PlayClient>[0]['gameSession'];

function buildGameSession(overrides: {
  gameStatus?: string;
  playerResult?: unknown;
  gameNotFound?: boolean;
  gameId?: string;
  setupPlies?: number;
}): GameSessionArg {
  return {
    gameConfig: {
      playerSide: 'white',
      engineConfig: { kind: 'stockfish', skillLevel: 5 },
      startingFen: undefined,
      setupPlies: overrides.setupPlies,
      perGamePrefs: undefined,
      initialPerGamePrefs: {},
      preferenceChangeLog: [],
      gameId: overrides.gameId ?? 'game-1',
    },
    gameState: {
      gameStatus: overrides.gameStatus ?? 'in_progress',
      playerResult: overrides.playerResult ?? null,
      isPlayerTurn: true,
      isLoading: false,
      lastMove: null,
      gameNotFound: overrides.gameNotFound ?? false,
    },
    moveState: { moves: ['e4', 'e5'], currentFen: 'fen', formattedPgn: [] },
    moveInput: { value: '', setValue: vi.fn(), error: null, clearMoveError: vi.fn() },
    aiMoveError: { message: null, retry: vi.fn() },
    actions: {
      handleSubmitMove: vi.fn(),
      handleResign: vi.fn(),
      handleUndo: vi.fn(),
      handleRestartFromPosition: vi.fn(),
      handleNewGameFromPosition: vi.fn(),
      commitMoveLog: vi.fn(),
      recordPeek: vi.fn(),
      recordMovePeek: vi.fn(),
      recordInvalid: vi.fn(),
      setPerGamePref: vi.fn(),
    },
    operationLogs: [],
    isAiThinking: false,
    aiMoveNotation: null,
    aiMoveSignal: 0,
  } as unknown as GameSessionArg;
}

function renderPlay(gameSession: GameSessionArg, opts: { isInitializing?: boolean } = {}): void {
  render(
    <PlayClient
      locale={'en' as Locale}
      gameSession={gameSession}
      initialMoveInputHint={
        'text' as unknown as Parameters<typeof PlayClient>[0]['initialMoveInputHint']
      }
      initialBoardVisibility="peek"
      isInitializing={opts.isInitializing ?? false}
      isAuthenticated={false}
      expInfo={null}
    />
  );
}

beforeEach(() => {
  replace.mockClear();
  push.mockClear();
  notFoundSpy.mockClear();
  finishedParam = null;
  isAuthModalOpen = false;
  guardAction = vi.fn();
});

describe('PlayClient — view selection', () => {
  it('renders skeletons while an in-progress game is initializing', () => {
    renderPlay(buildGameSession({ gameStatus: 'in_progress' }), { isInitializing: true });
    expect(screen.getByTestId('board-skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('moves-panel-skeleton')).toBeInTheDocument();
    expect(screen.queryByTestId('in-progress-panel')).not.toBeInTheDocument();
  });

  it('renders the in-progress panel + move list once initialized', () => {
    renderPlay(buildGameSession({ gameStatus: 'in_progress' }), { isInitializing: false });
    expect(screen.getByTestId('in-progress-panel')).toBeInTheDocument();
    expect(screen.getByTestId('moves-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('finished-panel')).not.toBeInTheDocument();
  });

  it('renders the finished panel when reviewing a finished game (finished=1)', () => {
    finishedParam = '1';
    renderPlay(buildGameSession({ gameStatus: 'checkmate', playerResult: 'win' }));
    expect(screen.getByTestId('finished-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('in-progress-panel')).not.toBeInTheDocument();
  });
});

describe('PlayClient — game-finished modal', () => {
  // The modal auto-opens a beat after the game ends, so the final position is
  // readable first (see FINISH_MODAL_AUTO_OPEN_DELAY_MS). Tests that want it on
  // screen have to let that beat pass.
  function settleAutoOpen(): void {
    act(() => {
      vi.advanceTimersByTime(FINISH_MODAL_AUTO_OPEN_DELAY_MS);
    });
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('leaves the finished board uncovered before the modal auto-opens', () => {
    renderPlay(buildGameSession({ gameStatus: 'checkmate', playerResult: 'win', gameId: 'g9' }));

    expect(screen.queryByTestId('finish-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('finished-panel')).toBeInTheDocument();
  });

  it('shows the finish modal (no redirect) when a game ends in live play', () => {
    renderPlay(buildGameSession({ gameStatus: 'checkmate', playerResult: 'win', gameId: 'g9' }));
    settleAutoOpen();
    expect(screen.getByTestId('finish-modal')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('Game Review card navigates to the result page', () => {
    renderPlay(buildGameSession({ gameStatus: 'checkmate', playerResult: 'win', gameId: 'g9' }));
    settleAutoOpen();
    screen.getByTestId('finish-review').click();
    expect(push).toHaveBeenCalledWith('/en/games/play/result?gameId=g9');
  });

  it('offers to publish the game only when a move was played in it', () => {
    renderPlay(buildGameSession({ gameStatus: 'checkmate', playerResult: 'win', setupPlies: 1 }));
    settleAutoOpen();
    expect(screen.getByTestId('finish-share')).toBeInTheDocument();
    cleanup();

    renderPlay(buildGameSession({ gameStatus: 'resigned', playerResult: 'loss', setupPlies: 2 }));
    settleAutoOpen();
    expect(screen.getByTestId('finish-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('finish-share')).not.toBeInTheDocument();
  });

  it('does NOT show the modal while reviewing a finished game (finished=1)', () => {
    finishedParam = '1';
    renderPlay(buildGameSession({ gameStatus: 'checkmate', playerResult: 'win' }));
    settleAutoOpen();
    expect(screen.queryByTestId('finish-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('finished-panel')).toBeInTheDocument();
  });

  it('does NOT show the modal for an in-progress game', () => {
    renderPlay(buildGameSession({ gameStatus: 'in_progress' }));
    settleAutoOpen();
    expect(screen.queryByTestId('finish-modal')).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('short-circuits to notFound when the game is missing', () => {
    renderPlay(buildGameSession({ gameNotFound: true }));
    expect(notFoundSpy).toHaveBeenCalled();
  });
});
