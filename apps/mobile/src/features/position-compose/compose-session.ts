import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core/fen";
import type { PersistentStorage } from "@blindfold-chess/features/common";
import type { MobilePositionDraft } from "@blindfold-chess/features/mobile-api";
import {
  addUnansweredKey,
  clearPendingPositionDraft,
  countDroppedTags,
  emptyPositionDraftPayload,
  POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS,
  POSITION_DRAFT_RETRY_MS,
  positionDraftPayloadKey,
  readPendingPositionDraft,
  readPositionDraftPayload,
  resolveInitialPositionDraft,
  writePendingPositionDraft,
  type PositionDraftKind,
  type PositionDraftPayload,
  type PositionDraftReferenceReport,
  type PositionDraftSyncStatus,
} from "@blindfold-chess/features/position-draft";

import { createListeners } from "../../lib/listeners";
import { publishProblem } from "./compose-validation";
import type * as DraftsApi from "./drafts-api";

/**
 * Compose session (作成中の問題): the puzzle or position-memory problem being
 * written, its automatic saving as a draft on the server, and its publishing.
 *
 * **One store per kind, at module level.** The steps (position, a puzzle's
 * solution, details) are separate routes, so no React state is common to
 * them. The store also outlives the screens: the last save is still sent
 * after the first screen has closed. It is plain TypeScript with the API and
 * the device storage passed in, so its transitions are tested without a
 * screen; `use-compose-session.ts` makes the app's two instances and reads
 * them from React.
 *
 * A session writes one kind only, and names it in everything it sends and
 * keeps: the server's draft, the publish request and the entry on the
 * device. A draft of the other kind does not open in it (`wrongKind`).
 *
 * **There is no save button.** The draft row is created by itself
 * {@link POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS} after the content stops being
 * empty, and every later change is saved the same way. Leaving asks nothing:
 * it saves, and the screen landed on says so. Leaving with nothing entered
 * creates nothing.
 *
 * The web follows the same rules, conflicts, retries and the device copy
 * included, with two differences. What starts its draft is a change from what
 * the form opened with, because its forms open filled in (a default title, a
 * copied problem) and are never empty. And it still asks before leaving while
 * the server refuses the content or a conflict waits: its editor is one
 * browser tab, and closing that takes the author away from the message.
 *
 * **Moving between steps does not wait for a save.** The web's next step
 * reads the server's copy, so it has to; here every step reads this store,
 * and writing goes on offline. Only {@link DraftSession.publish} needs the
 * server to be up to date.
 *
 * **Saving.** At most one save is under way; what changes meanwhile goes out
 * together in one more. Content the server did not take is kept on the device
 * (the shared pending entry). A passing failure is retried after
 * {@link POSITION_DRAFT_RETRY_MS} or with the next change, a refusal only with the
 * next change. A save on top of a revision the server has moved past is a
 * conflict, and saving stops until the author picks a version.
 *
 * A new draft is sent under an id chosen here, the same one until the server
 * has answered, also after the app was closed. A create whose answer was lost
 * therefore makes no second draft: the server says that it exists, and the
 * content is saved into it.
 *
 * Each problem being edited is one {@link Editing} object. A save still under
 * way when the session ends goes on acting on its own object, so its result
 * can never bring the ended session back or land in the next one.
 *
 * All of this is about drafts ({@link DraftSession}). A problem already
 * published is edited through the same {@link ComposeSession} but follows the
 * rules of `edit-session.ts`: nothing of it is saved by itself.
 */

export type ComposeState = {
  readonly kind: PositionDraftKind;
  readonly payload: PositionDraftPayload;
  /** The server's row and the revision last seen; `null` before it exists. */
  readonly link: { readonly draftId: string; readonly revision: number } | null;
  readonly sync: PositionDraftSyncStatus;
  /** Why the last save failed; `null` once one succeeds. */
  readonly errorCode: string | null;
  /** Set while the author has to choose between two versions. */
  readonly conflict: {
    /** ISO 8601. */
    readonly serverUpdatedAt: string;
    /** Whether this build can show the server's version. */
    readonly serverReadable: boolean;
  } | null;
  /** What opening the draft found about its tags and source; `null` when new. */
  readonly references: PositionDraftReferenceReport | null;
  /**
   * The board seen from Black's side. Never saved: it belongs to the view.
   * Only a puzzle's steps read it; a position to remember is seen from its
   * side to move (`COMPOSE_KINDS`).
   */
  readonly flipped: boolean;
  /**
   * The published problem being edited; `null` for a new problem or a draft.
   * `changed` says whether the content differs from what it was opened with,
   * which is what leaving would lose.
   */
  readonly target: {
    readonly positionId: string;
    readonly changed: boolean;
  } | null;
};

export type ComposeOpenResult =
  | "ok"
  | "notFound"
  | "unreadable"
  | "newerVersion"
  | "wrongKind"
  | "signedOut"
  | "offline"
  | "failed";

export type ComposeSessionDeps = Pick<
  typeof DraftsApi,
  "fetchDraft" | "createDraft" | "saveDraft" | "deleteDraft" | "publishDraft"
> & {
  readonly storage: PersistentStorage;
  /** The current time in milliseconds, for the device copy's timestamp. */
  readonly now: () => number;
  /** A new UUID, for a draft about to be created. */
  readonly newId: () => string;
};

/** The session of a new problem or a draft. */
export type DraftSession = {
  /** The problem being edited; `null` when there is none. */
  getState(): ComposeState | null;
  /** For `useSyncExternalStore`. */
  subscribe(listener: () => void): () => void;
  /** Calls `listener` whenever a draft was created, saved, deleted or published. */
  onDraftsChanged(listener: () => void): () => void;
  /** Starts a problem, from content that never reached the server if there is any. */
  startNew(): Promise<void>;
  /** Opens a draft. Nothing is being edited afterwards unless it is `"ok"`. */
  open(draftId: string): Promise<ComposeOpenResult>;
  update(changes: Partial<Omit<PositionDraftPayload, "version">>): void;
  setFlipped(flipped: boolean): void;
  /**
   * Saves now instead of after the delay. Resolves to whether the server has
   * what is on screen; nothing entered yet counts as such.
   */
  flush(): Promise<boolean>;
  /** Settles a conflict by saving this content over the server's version. */
  keepMine(): Promise<boolean>;
  /**
   * Settles a conflict by taking the server's version, dropping this one.
   * Does nothing when this build cannot read that version.
   */
  useServer(): void;
  /**
   * Publishes the problem and ends the session.
   *
   * This is the one operation that needs the server to hold the latest
   * content, because it publishes the server's row at a revision rather than
   * anything sent along. So it saves first and stops when that fails;
   * otherwise it would succeed with an older version, and nothing would tell
   * the author that the last edits are missing.
   *
   * Tags deleted since the draft was loaded are refused as
   * `draftTagsChanged`; the draft is then read again, so that `references`
   * names what was dropped, and publishing again goes through without them.
   */
  publish(): Promise<{ positionId: string } | { error: string }>;
  /** Deletes the draft and ends the session: `null`, or why it failed. */
  discard(): Promise<string | null>;
  /**
   * Ends the session as its screens close, saving in the background what is
   * unsaved. `"empty"` when nothing was entered and nothing is kept,
   * `"none"` when nothing was being edited.
   */
  leave(): "empty" | "draft" | "none";
  /** Writes unsaved content to the device, then tries to save it. */
  persistNow(): void;
};

/**
 * What the composer's screens write a problem through: a new one or a draft,
 * and also a published problem of the member's own. While one of those is
 * edited (`ComposeState.target`), `publish` saves the changes to it, `leave`
 * and `discard` drop them, and what saves a draft does nothing.
 */
export type ComposeSession = DraftSession & {
  /** Opens a published problem of the member's own for editing. */
  openPublished(positionId: string): Promise<ComposeOpenResult>;
};

const EMPTY_KEY = positionDraftPayloadKey(emptyPositionDraftPayload());

/**
 * Failures that pass by themselves. `temporarilyUnavailable` is the name the
 * server gives its own trouble (a 503).
 */
const PASSING_FAILURES: ReadonlySet<string> = new Set([
  "offline",
  "rateLimited",
  "serverError",
  "unavailable",
  "temporarilyUnavailable",
]);

/** The server's version in a conflict; `payload` is `null` when unreadable. */
type ServerCopy = {
  readonly revision: number;
  readonly payload: PositionDraftPayload | null;
  readonly references: PositionDraftReferenceReport | null;
};

/**
 * The key to count as saved for a payload the server sent. It sends a draft
 * without the tags that no longer exist, while its row still has them, and
 * refuses to publish that row. Such content therefore counts as unsaved.
 */
const ackKeyOf = (
  payload: PositionDraftPayload,
  references: PositionDraftReferenceReport | null,
) =>
  references !== null && countDroppedTags(references) > 0
    ? null
    : positionDraftPayloadKey(payload);

/**
 * The server's content when it is one of `sentKeys`, otherwise `null`. A save
 * whose answer was lost on the way (the request timed out) may have been
 * stored. The next one goes out on the old revision and is refused as a
 * conflict with this editor's own content; there is nothing to choose between
 * then.
 */
function ownContent(
  kind: PositionDraftKind,
  server: MobilePositionDraft,
  sentKeys: readonly string[],
): PositionDraftPayload | null {
  const read = readPositionDraftPayload(kind, server.payload);
  if (read.status !== "ok") return null;
  const key = ackKeyOf(read.payload, server.references);
  return key !== null && sentKeys.includes(key) ? read.payload : null;
}

/** A timer that is set again by replacing the one waiting. */
class Delay {
  private timer: ReturnType<typeof setTimeout> | null = null;

  get waiting(): boolean {
    return this.timer !== null;
  }

  set(run: () => void, ms: number): void {
    this.clear();
    this.timer = setTimeout(() => {
      this.timer = null;
      run();
    }, ms);
  }

  clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}

/** What an {@link Editing} needs of the store it belongs to. */
type Host = {
  readonly kind: PositionDraftKind;
  readonly deps: ComposeSessionDeps;
  /** Runs one operation on the device storage, after those asked for before. */
  onDevice<T>(run: () => Promise<T>): Promise<T | null>;
  /** Whether it is the problem being edited, not one already left. */
  isCurrent(editing: Editing): boolean;
  stateChanged(): void;
  draftsChanged(): void;
  /** Ends the session if it is still this one's. */
  end(editing: Editing): void;
};

/** One problem being edited, with its saves. */
class Editing {
  state: ComposeState;
  /** Whether this problem has an entry on the device. */
  onDevice: boolean;
  inFlight: Promise<boolean> | null = null;

  private readonly host: Host;
  /** The content key the server last took; `null` when it must be sent. */
  private ackKey: string | null;
  private serverCopy: ServerCopy | null = null;
  /**
   * The keys of what was sent since the last save that got through, those
   * from before the app was closed included.
   */
  private sentKeys: readonly string[];
  /** The id it is created under, should it be no draft yet. */
  private readonly newDraftId: string;
  /** A save was asked for while one was under way. */
  private again = false;
  /**
   * The draft is being deleted or published: a save now would hit a row that
   * is going away, or move the revision the publish names.
   */
  private locked = false;
  private publishing: ReturnType<DraftSession["publish"]> | null = null;
  private readonly debounce = new Delay();
  private readonly retry = new Delay();

  constructor(
    host: Host,
    payload: PositionDraftPayload,
    from: Partial<Pick<ComposeState, "link" | "references">> & {
      ackKey?: string | null;
      onDevice?: boolean;
      sentKeys?: readonly string[];
      newDraftId?: string;
    } = {},
  ) {
    this.host = host;
    this.ackKey = from.ackKey ?? null;
    this.onDevice = from.onDevice ?? false;
    this.sentKeys = from.sentKeys ?? [];
    this.newDraftId = from.newDraftId ?? host.deps.newId();
    this.state = {
      kind: host.kind,
      payload,
      link: from.link ?? null,
      sync: "idle",
      errorCode: null,
      conflict: null,
      references: from.references ?? null,
      flipped: isBlackToMoveFromFen(payload.fen),
      target: null,
    };
  }

  get key(): string {
    return positionDraftPayloadKey(this.state.payload);
  }

  /** Whether there is nothing to send: the server has it, or there is nothing. */
  get settled(): boolean {
    return this.key === (this.state.link === null ? EMPTY_KEY : this.ackKey);
  }

  setState(changes: Partial<ComposeState>): void {
    this.state = { ...this.state, ...changes };
    if (this.host.isCurrent(this)) this.host.stateChanged();
  }

  clearTimers(): void {
    this.debounce.clear();
    this.retry.clear();
  }

  keepOnDevice(): void {
    const { deps } = this.host;
    const { link, payload } = this.state;
    const savedAt = new Date(deps.now()).toISOString();
    const unansweredKeys = [...this.sentKeys];
    this.onDevice = true;
    void this.host.onDevice(() =>
      writePendingPositionDraft(deps.storage, {
        v: 1,
        kind: this.host.kind,
        draftId: link?.draftId ?? null,
        ...(link === null && { newDraftId: this.newDraftId }),
        baseRevision: link?.revision ?? null,
        payload,
        ...(unansweredKeys.length > 0 && { unansweredKeys }),
        savedAt,
      }),
    );
  }

  /**
   * Forgets this problem's device entry. The slot of one not yet on the
   * server is shared by all of its kind, so it is cleared only when this one
   * wrote it or was started from it: otherwise it holds another problem.
   */
  forgetOnDevice(): void {
    const draftId = this.state.link?.draftId ?? null;
    if (draftId === null && !this.onDevice) return;
    this.onDevice = false;
    void this.host.onDevice(() =>
      clearPendingPositionDraft(
        this.host.deps.storage,
        this.host.kind,
        draftId,
      ),
    );
  }

  update(changes: Partial<Omit<PositionDraftPayload, "version">>): void {
    const payload = { ...this.state.payload, ...changes };
    if (positionDraftPayloadKey(payload) === this.key) return;
    this.setState({ payload });
    if (this.state.conflict === null && !this.locked) this.scheduleSave();
  }

  /** Saves after the delay, counted from now; replaces a waiting retry. */
  private scheduleSave(): void {
    this.retry.clear();
    this.debounce.set(
      () => void this.requestSave(),
      POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS,
    );
  }

  private scheduleRetry(): void {
    // A change made meanwhile is already waiting to be sent, and an ended
    // session leaves its content to the device entry.
    if (!this.host.isCurrent(this) || this.debounce.waiting) return;
    this.retry.set(() => void this.requestSave(), POSITION_DRAFT_RETRY_MS);
  }

  /**
   * Saves, or joins the save under way and has it followed by one more when
   * the content has changed since. Every caller waits for the same run.
   */
  requestSave(): Promise<boolean> {
    if (this.locked) return Promise.resolve(false);
    if (this.inFlight !== null) {
      this.again = true;
      return this.inFlight;
    }
    const run = async () => {
      let ok: boolean;
      do {
        this.again = false;
        ok = await this.sendOnce();
        // A refusal is about the content sent, so newer content is worth
        // sending; a passing failure is left to its retry.
      } while (this.again && (ok || this.state.sync === "error"));
      this.again = false;
      this.inFlight = null;
      return ok;
    };
    this.inFlight = run();
    return this.inFlight;
  }

  /** One request. What it did is applied to the content as it is by then. */
  private async sendOnce(): Promise<boolean> {
    if (this.state.conflict !== null) return false;
    if (this.settled) {
      this.settleFailure();
      return true;
    }
    const { deps } = this.host;
    const { payload, link } = this.state;
    this.setState({ sync: "saving" });
    const sentKey = positionDraftPayloadKey(payload);
    this.sentKeys = addUnansweredKey(this.sentKeys, sentKey);
    const result =
      link === null
        ? await deps.createDraft(this.host.kind, payload, this.newDraftId)
        : await deps.saveDraft(link.draftId, link.revision, payload);

    if ("id" in result) {
      this.saved(payload, {
        draftId: link?.draftId ?? result.id,
        revision: result.revision,
      });
      return true;
    }
    if ("current" in result) {
      const { current } = result;
      const stored = ownContent(this.host.kind, current, this.sentKeys);
      if (link === null || stored === null) {
        this.raiseConflict(current);
        return false;
      }
      this.saved(stored, {
        draftId: link.draftId,
        revision: current.revision,
      });
      // An earlier save was the one stored: this one goes out on top of it,
      // unless the draft is being deleted.
      if (positionDraftPayloadKey(stored) !== sentKey && !this.locked) {
        this.again = true;
      }
      return true;
    }
    if (link === null && result.error === "draftExists") {
      this.linkToCreated();
      return this.locked ? false : this.sendOnce();
    }
    this.keepOnDevice();
    const passing = PASSING_FAILURES.has(result.error);
    this.setState({
      sync: passing ? "pendingLocal" : "error",
      errorCode: result.error,
    });
    if (passing) this.scheduleRetry();
    return false;
  }

  /**
   * An earlier create went through without its answer coming back. It wrote
   * revision 1, so the content is to be saved on top of that.
   */
  private linkToCreated(): void {
    const wasOnDevice = this.onDevice;
    // Under the old link, so the draft leaves the slot of new ones.
    this.forgetOnDevice();
    this.setState({ link: { draftId: this.newDraftId, revision: 1 } });
    if (wasOnDevice) this.keepOnDevice();
    this.host.draftsChanged();
  }

  /**
   * After a failure, the content was edited back to what the server has, or
   * to nothing: there is nothing left to say or to keep.
   */
  private settleFailure(): void {
    const { link, sync } = this.state;
    if (sync !== "pendingLocal" && sync !== "error") return;
    this.retry.clear();
    this.forgetOnDevice();
    this.setState({ sync: link === null ? "idle" : "saved", errorCode: null });
  }

  /** The server took `payload` and holds it at `link`. */
  private saved(
    payload: PositionDraftPayload,
    link: NonNullable<ComposeState["link"]>,
  ): void {
    const wasOnDevice = this.onDevice;
    // Under the old link, so a created draft leaves the slot of new ones.
    this.forgetOnDevice();
    this.retry.clear();
    this.sentKeys = [];
    this.ackKey = positionDraftPayloadKey(payload);
    this.setState({ link, sync: "saved", errorCode: null });
    // The entry may have held a later change than the one just taken: keep
    // that, now on top of the revision this save made.
    if (wasOnDevice && !this.settled) this.keepOnDevice();
    this.host.draftsChanged();
  }

  private raiseConflict(server: MobilePositionDraft): void {
    this.clearTimers();
    // On the device too: the app may be closed before the author chooses, and
    // opening the draft again then leads back here instead of losing this.
    this.keepOnDevice();
    const read = readPositionDraftPayload(this.host.kind, server.payload);
    this.serverCopy = {
      revision: server.revision,
      payload: read.status === "ok" ? read.payload : null,
      references: server.references,
    };
    this.setState({
      sync: "conflict",
      errorCode: "draftConflict",
      conflict: {
        serverUpdatedAt: server.updatedAt,
        serverReadable: read.status === "ok",
      },
    });
  }

  async flush(): Promise<boolean> {
    this.debounce.clear();
    if (this.state.conflict !== null) {
      this.keepOnDevice();
      return false;
    }
    let ok = await this.requestSave();
    // Changed again while it was being sent.
    while (ok && !this.settled) ok = await this.requestSave();
    return ok;
  }

  async keepMine(): Promise<boolean> {
    const { link } = this.state;
    if (this.serverCopy === null || link === null) return false;
    const { revision } = this.serverCopy;
    this.serverCopy = null;
    this.ackKey = null;
    this.setState({
      link: { draftId: link.draftId, revision },
      conflict: null,
      errorCode: null,
      sync: "saving",
    });
    return this.flush();
  }

  useServer(): void {
    const { link } = this.state;
    if (!this.serverCopy?.payload || link === null) return;
    const { payload, references, revision } = this.serverCopy;
    this.forgetOnDevice();
    this.serverCopy = null;
    this.ackKey = ackKeyOf(payload, references);
    this.setState({
      payload,
      link: { draftId: link.draftId, revision },
      references,
      conflict: null,
      errorCode: null,
      sync: "saved",
    });
  }

  /** Lets saves go on after a delete or publish that did not happen. */
  private unlock(): void {
    this.locked = false;
    if (this.settled || this.state.conflict !== null) return;
    if (this.host.isCurrent(this)) this.scheduleSave();
    else void this.requestSave();
  }

  publish(): ReturnType<DraftSession["publish"]> {
    // A second tap waits for the first instead of publishing again.
    this.publishing ??= this.publishOnce().finally(() => {
      this.publishing = null;
    });
    return this.publishing;
  }

  private async publishOnce(): ReturnType<DraftSession["publish"]> {
    const problem = publishProblem(this.state);
    if (problem !== null) return { error: problem.code };
    if (!(await this.flush())) {
      return { error: this.state.errorCode ?? "offline" };
    }
    const { link } = this.state;
    // Left or being deleted since: no longer to be published.
    if (link === null || !this.host.isCurrent(this) || this.locked) {
      return { error: "notFound" };
    }

    this.locked = true;
    this.clearTimers();
    const sentKey = this.key;
    const result = await this.host.deps.publishDraft(
      this.host.kind,
      link.draftId,
      link.revision,
    );
    if ("positionId" in result) {
      this.finish();
      return { positionId: result.positionId };
    }
    if ("current" in result) {
      this.locked = false;
      this.raiseConflict(result.current);
      return { error: "draftConflict" };
    }
    if (result.error === "draftTagsChanged") {
      await this.reload(link.draftId, sentKey);
    }
    this.unlock();
    return { error: result.error };
  }

  /**
   * Takes the server's copy again, unless it cannot be read or the author has
   * changed something since `sentKey`; publishing again then starts over.
   */
  private async reload(draftId: string, sentKey: string): Promise<void> {
    const draft = await this.host.deps.fetchDraft(draftId);
    if ("error" in draft || this.key !== sentKey) return;
    const read = readPositionDraftPayload(this.host.kind, draft.payload);
    if (read.status !== "ok") return;
    this.ackKey = ackKeyOf(read.payload, draft.references);
    this.setState({
      payload: read.payload,
      link: { draftId, revision: draft.revision },
      references: draft.references,
    });
  }

  async discard(): Promise<string | null> {
    this.locked = true;
    this.again = false;
    this.clearTimers();
    // A first save under way would otherwise create the draft after this.
    await this.inFlight;
    const { link } = this.state;
    let error: string | null = null;
    if (link === null) await this.deleteUnanswered();
    else error = await this.host.deps.deleteDraft(link.draftId);
    if (error !== null) {
      this.unlock();
      return error;
    }
    this.finish();
    return null;
  }

  /**
   * Deletes the draft a create without an answer may have made, whose work is
   * given up: the drafts list would go on showing it. Only as that create
   * wrote it, at revision 1: the author may have found the draft in the list
   * and gone on with it there. A failure is dropped, since new work can be
   * discarded offline; the draft can then still be deleted from the list.
   */
  async deleteUnanswered(): Promise<void> {
    if (this.state.link !== null || this.sentKeys.length === 0) return;
    const error = await this.host.deps.deleteDraft(this.newDraftId, 1);
    if (error === null) this.host.draftsChanged();
  }

  /** The draft is gone, published or deleted; stays locked for good. */
  private finish(): void {
    this.forgetOnDevice();
    this.clearTimers();
    this.host.end(this);
    this.host.draftsChanged();
  }

  persistNow(): void {
    if (this.settled) return;
    this.keepOnDevice();
    if (this.state.conflict !== null) return;
    // Refused as it stands, with no change waiting: nothing new to send.
    if (this.state.sync === "error" && !this.debounce.waiting) return;
    this.debounce.clear();
    void this.requestSave();
  }
}

/** What opening comes to for an error of the read; any other is `failed`. */
export const OPEN_ERRORS: ReadonlyMap<string, ComposeOpenResult> = new Map([
  ["notFound", "notFound"],
  ["signedOut", "signedOut"],
  ["offline", "offline"],
]);

export function createComposeSession(
  kind: PositionDraftKind,
  deps: ComposeSessionDeps,
): DraftSession {
  const stateListeners = createListeners();
  const draftListeners = createListeners();

  let current: Editing | null = null;
  /** The start or open under way, so asking twice for the same does it once. */
  let opening: {
    readonly draftId: string | null;
    readonly done: Promise<ComposeOpenResult>;
  } | null = null;
  /** Sessions that have ended while their last save is still being sent. */
  const departing = new Map<Editing, Promise<unknown>>();

  /**
   * Device storage runs one operation at a time, in the order asked for:
   * writes started together could otherwise finish in either order and leave
   * an older entry behind. A failure is dropped, since the editor still holds
   * the content and must not break over its spare copy.
   */
  let storageTail: Promise<unknown> = Promise.resolve();
  function onDevice<T>(run: () => Promise<T>): Promise<T | null> {
    const result = storageTail.then(run).catch(() => null);
    storageTail = result;
    return result;
  }

  function end(editing: Editing): void {
    if (editing !== current) return;
    current = null;
    stateListeners.notify();
  }

  const host: Host = {
    kind,
    deps,
    onDevice,
    isCurrent: (editing) => editing === current,
    stateChanged: stateListeners.notify,
    draftsChanged: draftListeners.notify,
    end,
  };

  function leave(): "empty" | "draft" | "none" {
    // Also gives up an open still under way: nobody is waiting for it.
    opening = null;
    const editing = current;
    if (editing === null) return "none";
    editing.clearTimers();
    end(editing);
    const { settled } = editing;
    // A first save under way creates the draft whatever was cleared since.
    const saving = editing.inFlight !== null;
    if (settled && !saving && editing.state.link === null) {
      editing.forgetOnDevice();
      void editing.deleteUnanswered();
      return "empty";
    }
    if (!settled) editing.keepOnDevice();
    if ((!settled || saving) && editing.state.conflict === null) {
      const sent = editing.requestSave().finally(() => {
        departing.delete(editing);
      });
      departing.set(editing, sent);
    }
    return "draft";
  }

  /**
   * Waits for the last save of an ended session of the same draft (or, for
   * `null`, of one not on the server yet). Read before it is through,
   * the device entry and the server would show content halfway: a new problem
   * would start as a second copy of the one just left, and a draft reopened
   * at once would run into a conflict with its own save.
   */
  async function departed(draftId: string | null): Promise<void> {
    await Promise.all(
      [...departing]
        .filter(
          ([editing]) => (editing.state.link?.draftId ?? null) === draftId,
        )
        .map(([, sent]) => sent),
    );
  }

  /**
   * Leaves what is being edited and puts what `load` finds in its place,
   * unless something else was started or left in the meantime.
   */
  function begin(
    draftId: string | null,
    load: () => Promise<Editing | ComposeOpenResult>,
  ): Promise<ComposeOpenResult> {
    if (opening !== null && opening.draftId === draftId) return opening.done;
    leave();
    const run = async (): Promise<ComposeOpenResult> => {
      await departed(draftId);
      const loaded = await load();
      if (opening !== mine) return "failed";
      opening = null;
      if (typeof loaded === "string") return loaded;
      current = loaded;
      stateListeners.notify();
      // Content from the device goes out at once: it has waited long enough.
      if (loaded.onDevice) void loaded.requestSave();
      return "ok";
    };
    const mine = { draftId, done: run() };
    opening = mine;
    return mine.done;
  }

  async function loadNew(): Promise<Editing> {
    const pending = await onDevice(() =>
      readPendingPositionDraft(deps.storage, kind, null),
    );
    return pending === null
      ? new Editing(host, emptyPositionDraftPayload())
      : new Editing(host, pending.payload, {
          onDevice: true,
          sentKeys: pending.unansweredKeys,
          newDraftId: pending.newDraftId,
        });
  }

  async function loadDraft(
    draftId: string,
  ): Promise<Editing | ComposeOpenResult> {
    const draft = await deps.fetchDraft(draftId);
    if ("error" in draft) return OPEN_ERRORS.get(draft.error) ?? "failed";
    if (draft.kind !== kind) return "wrongKind";
    const read = readPositionDraftPayload(kind, draft.payload);
    if (read.status !== "ok") {
      return read.reason === "newerVersion" ? "newerVersion" : "unreadable";
    }
    const pending = await onDevice(() =>
      readPendingPositionDraft(deps.storage, kind, draftId),
    );
    const initial = resolveInitialPositionDraft(
      { revision: draft.revision, payload: read.payload },
      pending,
    );
    if (pending !== null && !initial.saveOnMount) {
      // The server has this content. Left behind, the entry would come up
      // again as unsaved work once the draft has moved on elsewhere.
      void onDevice(() =>
        clearPendingPositionDraft(deps.storage, kind, draftId),
      );
    }
    return new Editing(host, initial.payload, {
      link: { draftId, revision: initial.revision },
      references: draft.references,
      ackKey: ackKeyOf(read.payload, draft.references),
      onDevice: initial.saveOnMount,
      sentKeys: pending?.unansweredKeys,
    });
  }

  return {
    getState: () => current?.state ?? null,
    subscribe: stateListeners.subscribe,
    onDraftsChanged: draftListeners.subscribe,
    async startNew() {
      await begin(null, loadNew);
    },
    open: (draftId) => begin(draftId, () => loadDraft(draftId)),
    update: (changes) => current?.update(changes),
    setFlipped: (flipped) => current?.setState({ flipped }),
    flush: async () => current === null || current.flush(),
    keepMine: async () => current !== null && current.keepMine(),
    useServer: () => current?.useServer(),
    publish: async () => current?.publish() ?? { error: "notFound" },
    discard: async () => (current === null ? null : current.discard()),
    leave,
    persistNow: () => current?.persistNow(),
  };
}
