import type { MobileLikeState } from "@blindfold-chess/features/mobile-api";

import { callMobileApi, errorCodeOf } from "../../auth/api-client";

export type LikeState = MobileLikeState;

/**
 * What can be liked in the app, from its page and (the two problems) from
 * its result screen, and the route that holds its like: a
 * puzzle (`/puzzles/[id]/like`), a position-memory problem
 * (`/position-memory/[id]/like`), a public announcement
 * (`/announcements/[slug]/like`, in the app's language, which picks the
 * locale variant a like is written against as on the web), or a game a
 * member published (`/games/shared/[id]/like`), or a chunk a member wrote
 * (`/chunks/[slug]/like`).
 *
 * A published game's like route differs from the others, and a chunk's is
 * like it (what follows about a published game holds for both, each read
 * from its own page, `GET /chunks/[slug]` for a chunk): it has no GET, and
 * it does not toggle. `POST` sets the like and `DELETE` takes it back, each
 * idempotent, so a retried request can never flip it the wrong way. The
 * viewer's like and the total come with the game itself
 * (`GET /games/shared/[id]`), which is where {@link fetchLikeState} reads
 * them.
 */
export type LikeTarget =
  | { kind: "puzzle"; id: string }
  | { kind: "memoryPosition"; id: string }
  | { kind: "announcement"; slug: string; locale: string }
  | { kind: "sharedGame"; id: string }
  | { kind: "chunk"; slug: string };

export function likePath(target: LikeTarget): string {
  switch (target.kind) {
    case "puzzle":
      return `/puzzles/${encodeURIComponent(target.id)}/like`;
    case "memoryPosition":
      return `/position-memory/${encodeURIComponent(target.id)}/like`;
    case "announcement":
      return `/announcements/${encodeURIComponent(target.slug)}/like?locale=${encodeURIComponent(target.locale)}`;
    case "sharedGame":
      return `/games/shared/${encodeURIComponent(target.id)}/like`;
    case "chunk":
      return `/chunks/${encodeURIComponent(target.slug)}/like`;
  }
}

/** Where the viewer's like on `target` is read from. */
function likeStatePath(target: LikeTarget): string {
  if (target.kind === "sharedGame") {
    return `/games/shared/${encodeURIComponent(target.id)}`;
  }
  if (target.kind === "chunk") {
    return `/chunks/${encodeURIComponent(target.slug)}`;
  }
  return likePath(target);
}

/**
 * What names a like whose route has no toggle in {@link sharedGameLikes}:
 * a published game's id or a chunk's slug, told apart by the kind. `null`
 * for a like that toggles.
 */
function setLikeKey(target: LikeTarget): string | null {
  if (target.kind === "sharedGame") return `sharedGame:${target.id}`;
  if (target.kind === "chunk") return `chunk:${target.slug}`;
  return null;
}

/**
 * The last like the server confirmed on each published game and chunk, by
 * {@link setLikeKey}:
 * what a press on its heart means. The route has no toggle, so the press
 * must say which way it goes, and the way the player means is away from
 * the heart they see, which is drawn from these same answers. Asking the
 * server again at the press could flip the like the other way from what
 * the heart showed, if it changed on another device.
 */
const sharedGameLikes = new Map<string, boolean>();

/**
 * Counts the like writes started, so that a read which was under way
 * while a write went out does not overwrite the write's newer answer in
 * {@link sharedGameLikes}.
 */
let likeWrites = 0;

/** Forgets the published games' known likes. Tests only. */
export function resetSharedGameLikesForTests(): void {
  sharedGameLikes.clear();
  likeWrites = 0;
}

function isLikeState(v: unknown): v is LikeState {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as LikeState).liked === "boolean" &&
    typeof (v as LikeState).likeCount === "number"
  );
}

async function readState(response: Response): Promise<LikeState | "failed"> {
  if (!response.ok) return "failed";
  const body: unknown = await response.json().catch(() => undefined);
  return isLikeState(body) ? body : "failed";
}

/**
 * The like's state for this viewer. Signed out it is read without a token,
 * and `liked` is false. Never rejects.
 */
export async function fetchLikeState(
  target: LikeTarget,
  signedIn: boolean,
): Promise<LikeState | "failed"> {
  const writesBefore = likeWrites;
  const response = await callMobileApi(likeStatePath(target), {
    anonymous: !signedIn,
  });
  const state =
    typeof response === "string" ? "failed" : await readState(response);
  if (state === "failed") return "failed";
  const key = setLikeKey(target);
  if (key !== null && likeWrites === writesBefore) {
    sharedGameLikes.set(key, state.liked);
  }
  // Only the like's two fields: a published game's read brings the whole
  // game, which is not the like's state to hand on.
  return { liked: state.liked, likeCount: state.likeCount };
}

/**
 * Likes or unlikes for the signed-in user. Never rejects.
 * - `signedOut` — no session, or the server no longer accepts it.
 * - `profileRequired` — signed in without a username: a like names its
 *   liker, as on the web, so it waits until one is chosen.
 *
 * A published game is liked with `POST` or unliked with `DELETE`, away from
 * the like last confirmed for it (see {@link sharedGameLikes}); with none
 * known yet, the like is read first.
 */
export async function toggleLike(target: LikeTarget): Promise<LikeWriteResult> {
  let method: "POST" | "DELETE" = "POST";
  const key = setLikeKey(target);
  if (key !== null) {
    let liked = sharedGameLikes.get(key);
    if (liked === undefined) {
      const read = await fetchLikeState(target, true);
      if (read === "failed") return "failed";
      liked = read.liked;
    }
    method = liked ? "DELETE" : "POST";
  }
  return sendLike(target, method);
}

/** Writes the like of `target` and remembers what the server confirmed. */
async function sendLike(
  target: LikeTarget,
  method: "POST" | "PUT" | "DELETE",
): Promise<LikeWriteResult> {
  likeWrites += 1;
  const state = await writeLike(likePath(target), method);
  const key = setLikeKey(target);
  if (typeof state !== "string" && key !== null) {
    sharedGameLikes.set(key, state.liked);
  }
  return state;
}

/**
 * Likes (`liked` true) or unlikes a published game, a chunk or a problem from
 * a row that was sent its like, so the row says which way the press goes and
 * nothing is read first. A game's or a chunk's own page then starts from the
 * same answer; a problem's reads its like itself.
 *
 * A problem's route sets the like with `PUT`, because its `POST` toggles.
 */
export function setContentLike(
  target: Extract<
    LikeTarget,
    { kind: "sharedGame" | "chunk" | "puzzle" | "memoryPosition" }
  >,
  liked: boolean,
): Promise<LikeWriteResult> {
  if (!liked) return sendLike(target, "DELETE");
  return sendLike(target, setLikeKey(target) === null ? "PUT" : "POST");
}

/**
 * The result of a like's write: the state the server now holds, or why
 * there is none (as {@link toggleLike} names them).
 */
export type LikeWriteResult =
  LikeState | "signedOut" | "profileRequired" | "failed";

/**
 * Sends one like write to `path` and reads the state it answers. Never
 * rejects.
 *
 * For a like whose route has no toggle and no state of its own to read
 * (`POST` likes and `DELETE` unlikes, each idempotent): the caller says
 * which way the press goes, from the heart it drew, so a retried request
 * can never flip it the wrong way.
 */
export async function writeLike(
  path: string,
  method: "POST" | "PUT" | "DELETE",
): Promise<LikeWriteResult> {
  const response = await callMobileApi(path, { method });
  if (response === "signedOut") return "signedOut";
  if (typeof response === "string") return "failed";
  if (response.status === 403) {
    const code = await errorCodeOf(response);
    if (code === "profileRequired") return "profileRequired";
    return "failed";
  }
  return readState(response);
}
