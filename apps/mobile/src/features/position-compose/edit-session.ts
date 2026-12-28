import {
  isBlackToMoveFromFen,
  toPositionKey,
} from "@blindfold-chess/features/chess-core/fen";
import type {
  MobileProblemEditSource,
  MobileProblemUpdateRequest,
} from "@blindfold-chess/features/mobile-api";
import {
  positionDraftPayloadKey,
  type PositionDraftKind,
  type PositionDraftPayload,
} from "@blindfold-chess/features/position-draft";

import { createListeners } from "../../lib/listeners";
import { COMPOSE_KINDS } from "./compose-kinds";
import {
  OPEN_ERRORS,
  type ComposeOpenResult,
  type ComposeSession,
  type ComposeState,
  type DraftSession,
} from "./compose-session";
import { publishProblem } from "./compose-validation";
import type * as ProblemEditApi from "./problem-edit-api";

/**
 * Edit session (公開済みの問題の編集): a published problem of the member's own
 * while its author changes it, from reading its content to sending the
 * changes.
 *
 * **It looks like the session of a draft.** {@link combineSessions} puts it
 * behind the same `ComposeSession` and `ComposeState` as the draft's, so the
 * composer's screens (position, solution, details, tags) serve both and ask
 * `ComposeState.target` only where the two differ. It is a session of its own
 * rather than a mode of the draft's: every rule there (automatic saves,
 * retries, conflicts, the copy on the device) would need a branch that does
 * nothing for an edit, and one forgotten branch would save the edit as a
 * draft.
 *
 * **Nothing is kept until the author saves.** An edit is neither a draft on
 * the server nor an entry on the device, and leaving drops it. Published
 * content goes on changing under a kept copy: an accepted edit request adds
 * tags without moving the problem's `updated_at`, so a copy taken up again
 * later could not tell that it is out of date, and saving it would undo what
 * was accepted. Drafts of published problems need an answer to that first.
 * Tracking: GitHub issue #210.
 *
 * **A tag list is sent only when the author changed it**, themes and chunks
 * each on their own. The server leaves a list alone that is not sent and
 * replaces one that is. Sending back the tags the edit started from would
 * silently remove those of an edit request accepted in the meantime. What
 * remains is an edit that does touch that list, as in the web's edit form;
 * sending only the additions and removals would close that too, but needs
 * another contract on the server.
 */
export type EditSession = {
  /** The problem being edited; `null` when there is none. */
  getState(): ComposeState | null;
  /** For `useSyncExternalStore`. */
  subscribe(listener: () => void): () => void;
  /** Reads a problem and starts on it. Nothing is edited unless it is `"ok"`. */
  open(positionId: string): Promise<ComposeOpenResult>;
  /** Changes the content here only; nothing is sent or kept. */
  update(changes: Partial<Omit<PositionDraftPayload, "version">>): void;
  setFlipped(flipped: boolean): void;
  /** Sends the changes and ends the session, which stays when that fails. */
  save(): Promise<{ positionId: string } | { error: string }>;
  /** Ends the session, dropping what was not saved. */
  leave(): void;
};

export type EditSessionDeps = Pick<
  typeof ProblemEditApi,
  "fetchProblemEditSource" | "updateProblem"
> & {
  /** Called when the server took the changes, also after the author left. */
  readonly saved: (positionId: string) => void;
};

/** Tags are a set: picking one again after removing it changes nothing. */
const inOrder = (ids: readonly string[]) => [...ids].sort();

const sameTags = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify(inOrder(a)) === JSON.stringify(inOrder(b));

/**
 * Equal for two contents that are the same problem to its author.
 *
 * The FEN is compared without its move counters. The position form always
 * writes them as `0 1`, while a published problem can have any (one made from
 * a position in a game does), so moving a piece and putting it back does not
 * give the original string again. Compared as strings, the problem would stay
 * changed: a question before leaving, and a save that changes nothing. Only
 * the comparison drops them; what is held and sent keeps its FEN as it is.
 *
 * Known limit: a problem whose castling rights or en-passant square do not fit
 * its board counts as changed as soon as it is opened, because the form drops
 * them. Such problems are rare.
 */
const contentKey = (payload: PositionDraftPayload) =>
  positionDraftPayloadKey({
    ...payload,
    fen: toPositionKey(payload.fen),
    themeIds: inOrder(payload.themeIds),
    chunkIds: inOrder(payload.chunkIds),
  });

const payloadOf = (source: MobileProblemEditSource): PositionDraftPayload => ({
  version: 1,
  fen: source.fen,
  title: source.title,
  description: source.description,
  themeIds: source.themeIds,
  chunkIds: source.chunkIds,
  forkedFromId: null,
  solution: source.solution,
});

function updateRequest(
  kind: PositionDraftKind,
  original: PositionDraftPayload,
  payload: PositionDraftPayload,
): MobileProblemUpdateRequest {
  const { fen, title, description, solution, themeIds, chunkIds } = payload;
  return {
    fen,
    title,
    description,
    ...(COMPOSE_KINDS[kind].hasSolution && { solution }),
    ...(!sameTags(original.themeIds, themeIds) && { themeIds }),
    ...(!sameTags(original.chunkIds, chunkIds) && { chunkIds }),
  };
}

type SaveResult = Awaited<ReturnType<EditSession["save"]>>;

/** One problem being edited; `state` is replaced with every change. */
type Edit = {
  readonly positionId: string;
  readonly original: PositionDraftPayload;
  state: ComposeState;
};

export function createEditSession(
  kind: PositionDraftKind,
  deps: EditSessionDeps,
): EditSession {
  const listeners = createListeners();
  let current: Edit | null = null;
  /** The open under way, so asking twice for the same problem does it once. */
  let opening: {
    readonly positionId: string;
    readonly done: Promise<ComposeOpenResult>;
  } | null = null;
  /** The saves under way, by problem; one may outlive its session. */
  const saving = new Map<string, Promise<SaveResult>>();

  function setCurrent(next: Edit | null): void {
    if (next === current) return;
    current = next;
    listeners.notify();
  }

  function setState(changes: Partial<ComposeState>): void {
    if (current === null) return;
    current.state = { ...current.state, ...changes };
    listeners.notify();
  }

  function leave(): void {
    // Also gives up an open still under way: nobody is waiting for it.
    opening = null;
    setCurrent(null);
  }

  async function load(positionId: string): Promise<Edit | ComposeOpenResult> {
    // Read before a save of the same problem is through, the content would be
    // the old one, and saving that would undo the first save.
    await saving.get(positionId);
    const source = await deps.fetchProblemEditSource(kind, positionId);
    if ("error" in source) return OPEN_ERRORS.get(source.error) ?? "failed";
    const original = payloadOf(source);
    return {
      positionId,
      original,
      state: {
        kind,
        payload: original,
        link: null,
        sync: "idle",
        errorCode: null,
        conflict: null,
        references: null,
        flipped: isBlackToMoveFromFen(original.fen),
        target: { positionId, changed: false },
      },
    };
  }

  function open(positionId: string): Promise<ComposeOpenResult> {
    if (opening?.positionId === positionId) return opening.done;
    leave();
    const run = async (): Promise<ComposeOpenResult> => {
      const loaded = await load(positionId);
      // Left, or another problem opened, in the meantime.
      if (opening !== mine) return "failed";
      opening = null;
      if (typeof loaded === "string") return loaded;
      setCurrent(loaded);
      return "ok";
    };
    const mine = { positionId, done: run() };
    opening = mine;
    return mine.done;
  }

  async function send(edit: Edit): Promise<SaveResult> {
    const { positionId, original, state } = edit;
    const result = await deps.updateProblem(
      kind,
      positionId,
      updateRequest(kind, original, state.payload),
    );
    if ("error" in result) return { error: result.error };
    if (current === edit) setCurrent(null);
    deps.saved(positionId);
    return { positionId };
  }

  return {
    getState: () => current?.state ?? null,
    subscribe: listeners.subscribe,
    open,
    update(changes) {
      if (current === null) return;
      const { positionId, original, state } = current;
      const payload = { ...state.payload, ...changes };
      if (
        positionDraftPayloadKey(payload) ===
        positionDraftPayloadKey(state.payload)
      ) {
        return;
      }
      const changed = contentKey(payload) !== contentKey(original);
      setState({ payload, target: { positionId, changed } });
    },
    setFlipped: (flipped) => setState({ flipped }),
    async save() {
      if (current === null) return { error: "notFound" };
      const { positionId, state } = current;
      // A second tap waits for the first instead of sending again.
      const underWay = saving.get(positionId);
      if (underWay !== undefined) return underWay;
      const problem = publishProblem(state);
      if (problem !== null) return { error: problem.code };
      const sent = send(current).finally(() => saving.delete(positionId));
      saving.set(positionId, sent);
      return sent;
    },
    leave,
  };
}

/**
 * The two sessions of a kind as the one its screens use: the published
 * problem while there is one, otherwise the draft.
 *
 * Starting either leaves the other first, so at most one of them has a
 * problem. The operations that save a draft or settle its conflict therefore
 * go to the draft's session as they are: during an edit it is empty, and they
 * do nothing (`flush` answers `true`: no draft waits to be saved). That holds
 * for `persistNow` too, when the app goes to the background.
 */
export function combineSessions(
  draft: DraftSession,
  edit: EditSession,
): ComposeSession {
  const editing = () => edit.getState() !== null;
  return {
    ...draft,
    getState: () => edit.getState() ?? draft.getState(),
    subscribe(listener) {
      const stops = [draft.subscribe(listener), edit.subscribe(listener)];
      return () => {
        for (const stop of stops) stop();
      };
    },
    startNew() {
      edit.leave();
      return draft.startNew();
    },
    open(draftId) {
      edit.leave();
      return draft.open(draftId);
    },
    openPublished(positionId) {
      draft.leave();
      return edit.open(positionId);
    },
    update: (changes) => (editing() ? edit : draft).update(changes),
    setFlipped: (flipped) => (editing() ? edit : draft).setFlipped(flipped),
    publish: () => (editing() ? edit.save() : draft.publish()),
    async discard() {
      if (!editing()) return draft.discard();
      edit.leave();
      return null;
    },
    leave() {
      edit.leave();
      return draft.leave();
    },
  };
}
