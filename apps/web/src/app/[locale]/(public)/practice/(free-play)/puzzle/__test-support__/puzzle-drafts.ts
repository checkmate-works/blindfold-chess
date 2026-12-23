import type { PuzzleDraftV1 } from '../_lib/draft-storage';
import type { PuzzleEditDraftV1 } from '../_lib/edit-draft-storage';

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * A stored draft of a new puzzle, for tests: the starting position, no
 * moves, the board tab. A test passes only the fields it is about, so a
 * field added to the draft is given its test value here and not in every
 * test file.
 */
export function makePuzzleDraft(overrides: Partial<PuzzleDraftV1> = {}): PuzzleDraftV1 {
  return {
    version: 1,
    fen: STARTING_FEN,
    title: 'Test puzzle',
    description: '',
    moves: [],
    notes: [],
    activeTab: 'board',
    sideToMove: 'w',
    flipped: false,
    userFlipped: false,
    ...overrides,
  };
}

/** As {@link makePuzzleDraft}, for the stored draft of an edit to a puzzle. */
export function makePuzzleEditDraft(overrides: Partial<PuzzleEditDraftV1> = {}): PuzzleEditDraftV1 {
  return {
    version: 1,
    fen: STARTING_FEN,
    title: 'Test puzzle',
    description: '',
    moves: [],
    notes: [],
    activeTab: 'board',
    sideToMove: 'w',
    flipped: false,
    themeIds: [],
    chunkIds: [],
    ...overrides,
  };
}
