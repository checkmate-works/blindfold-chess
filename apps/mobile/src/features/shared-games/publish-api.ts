import type {
  MobilePublishGameRequest,
  MobilePublishGameResponse,
  MobileSharedGameDetail,
  MobileTermsAcceptanceRequest,
  MobileUpdateSharedGameRequest,
} from "@blindfold-chess/features/mobile-api";

import {
  callMobileApi,
  failureCodeOf,
  type MobileApiInit,
} from "../../auth/api-client";
import { readMobileJson } from "../../auth/read-mobile-json";
import { playedPlies } from "../ai-game/lib/start-params";
import {
  clearGamePublished,
  loadSavedGames,
  type SavedGame,
} from "../game-history/game-history";

/**
 * Publishing a game played on this device as a shared game, and the
 * owner's edit and withdrawal of it (`/api/mobile/v1/games/shared`).
 *
 * Only registered members publish from the app. The web also lets a player
 * without an account publish and hands them a manage token; the app does
 * not, because a game published without an account is never listed in the
 * app (so its author could not see it here), and the token would need
 * storage and a claim flow of its own. Signed out, or signed in without a
 * username, the entry points lead to registration instead of here.
 *
 * Every call resolves, never rejects: to what the server confirmed, or to
 * `{ error }` with the server's code (`moderation.inappropriateContent`,
 * `invalid_title`, `notFound`, …), the call's own failure (`signedOut`,
 * `offline`, `unavailable`), or `serverError` when a 2xx answer is not the
 * shape asked for. The screens turn the code into words with
 * {@link publishErrorKey}.
 */
export type PublishFailure = { readonly error: string };

/**
 * The longest title and description the server accepts, once trimmed. Copied
 * from the web's `MAX_TITLE_LENGTH` / `MAX_DESCRIPTION_LENGTH`
 * (`apps/web/src/lib/games/publish-constants.ts`), which no package exports;
 * the server checks them again, so a drift shows as `invalid_title` /
 * `invalid_description` rather than as a stored oversized text.
 */
export const MAX_TITLE_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 2000;

/** The words of a shared game the owner may change. */
export type SharedGameText = {
  readonly title: string;
  /** Empty for none. */
  readonly description: string;
};

/** What the form's fields hold that the server would refuse, or null. */
export function sharedGameTextProblem(
  text: SharedGameText,
): "titleRequired" | "titleTooLong" | "descriptionTooLong" | null {
  const title = text.title.trim();
  if (title === "") return "titleRequired";
  if (title.length > MAX_TITLE_LENGTH) return "titleTooLong";
  if (text.description.trim().length > MAX_DESCRIPTION_LENGTH)
    return "descriptionTooLong";
  return null;
}

/**
 * Whether `game` may be offered for publishing: finished, with at least one
 * move played in it, and not published already. A game in progress could
 * still change after it is shown to others, and a game with no move played
 * has nothing to show: one started from an opening and resigned at once
 * holds only the opening's moves, which nobody played (`playedPlies`).
 */
export function canPublishGame(game: SavedGame): boolean {
  return (
    game.result !== undefined &&
    playedPlies(game) > 0 &&
    game.sharedGameId === undefined
  );
}

/**
 * The request that publishes `game` with `text`. The game's records
 * (`operationLogs`, `operationTotals`, `playSettings`, `playSettingsLog`) go
 * as kept: the server validates them and grades a published win for the
 * 1kyu / 1dan game requirements from them, as it does a reported one. So do
 * the moves set up before the game began (`setupPlies`), sent only when
 * there were any, as the web's publication sends them: the server needs them
 * to put each operation log on its own move, and to refuse a rank to a game
 * that did not start from the first move. Null
 * for a game {@link canPublishGame} would not offer, whose result the request
 * could not carry.
 */
export function publishRequestOf(
  game: SavedGame,
  text: SharedGameText,
): MobilePublishGameRequest | null {
  if (game.result === undefined || playedPlies(game) === 0) return null;
  const description = text.description.trim();
  return {
    title: text.title.trim(),
    ...(description ? { description } : {}),
    moves: game.moves,
    ...(game.startingFen ? { startingFen: game.startingFen } : {}),
    ...(game.setupPlies ? { setupPlies: game.setupPlies } : {}),
    playerColor: game.playerColor,
    result: game.result,
    engine: { kind: "stockfish", skillLevel: game.skillLevel },
    ...(game.operationLogs ? { operationLogs: game.operationLogs } : {}),
    ...(game.operationTotals ? { operationTotals: game.operationTotals } : {}),
    ...(game.playSettings ? { playSettings: game.playSettings } : {}),
    ...(game.playSettingsLog ? { playSettingsLog: game.playSettingsLog } : {}),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Sends a write and reads its 2xx JSON body; the error code otherwise. The
 * write routes answer a refusal with a code in a non-2xx body, which
 * `failureCodeOf` reads, so `readMobileJson` (which drops it) is not used.
 */
async function write(
  path: string,
  init: MobileApiInit,
): Promise<{ body: Record<string, unknown> } | PublishFailure> {
  const response = await callMobileApi(path, init);
  const error = await failureCodeOf(response);
  if (error !== null || typeof response === "string") {
    return { error: error ?? "serverError" };
  }
  const body: unknown = await response.json().catch(() => undefined);
  return isObject(body) ? { body } : { error: "serverError" };
}

/**
 * Publishes `game` with `text` (`POST /games/shared`) and answers the shared
 * game's id and the ranks the publication granted (slugs, lowest first;
 * empty for none). The caller records the id on the game
 * (`markGamePublished`). A game that cannot be published is `invalid_input`
 * without a request.
 */
export async function publishGame(
  game: SavedGame,
  text: SharedGameText,
): Promise<MobilePublishGameResponse | PublishFailure> {
  const request = publishRequestOf(game, text);
  if (!request) return { error: "invalid_input" };
  const result = await write("/games/shared", {
    method: "POST",
    body: request,
  });
  if ("error" in result) return result;
  const { id, grantedRanks } = result.body;
  if (typeof id !== "string" || id === "") return { error: "serverError" };
  return {
    id,
    grantedRanks: Array.isArray(grantedRanks)
      ? grantedRanks.filter((slug): slug is string => typeof slug === "string")
      : [],
  };
}

/**
 * The current title and description of the shared game `id`
 * (`GET /games/shared/[id]`), to start the edit form from. `notFound` when
 * the server will not show it (withdrawn, removed by a moderator).
 */
export async function readSharedGameText(
  id: string,
): Promise<SharedGameText | PublishFailure> {
  const result = await readMobileJson(
    `/games/shared/${encodeURIComponent(id)}`,
  );
  if ("error" in result) {
    return {
      error:
        result.error === "serverError" && result.status === 404
          ? "notFound"
          : result.error,
    };
  }
  const body = result.body as Partial<MobileSharedGameDetail> | undefined;
  if (!isObject(body) || typeof body.title !== "string") {
    return { error: "serverError" };
  }
  return {
    title: body.title,
    description: typeof body.description === "string" ? body.description : "",
  };
}

/**
 * Replaces the title and description of the member's shared game `id`
 * (`PATCH /games/shared/[id]`); the game itself is never changed. An empty
 * description clears it.
 */
export async function updateSharedGame(
  id: string,
  text: SharedGameText,
): Promise<{ readonly ok: true } | PublishFailure> {
  const description = text.description.trim();
  const body: MobileUpdateSharedGameRequest = {
    title: text.title.trim(),
    description: description === "" ? null : description,
  };
  const result = await write(`/games/shared/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
  return "error" in result ? result : { ok: true };
}

/**
 * Withdraws the member's shared game `id` (`DELETE /games/shared/[id]`): it
 * leaves every public list, and its likes go with it. `notFound` when it is
 * no longer there to withdraw.
 */
export async function deleteSharedGame(
  id: string,
): Promise<{ readonly ok: true } | PublishFailure> {
  const result = await write(`/games/shared/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return "error" in result ? result : { ok: true };
}

/**
 * Withdraws the shared game `sharedGameId` and forgets, on every game of
 * this device published as it, that it was published, so each can be
 * published again. A `notFound` counts as withdrawn: the game is already
 * out of every list (withdrawn on the web, or removed), and keeping its id
 * would leave the game marked "Published" with nothing behind it.
 */
export async function withdrawSharedGame(
  sharedGameId: string,
): Promise<{ readonly ok: true } | PublishFailure> {
  const result = await deleteSharedGame(sharedGameId);
  if ("error" in result && result.error !== "notFound") return result;
  const games = await loadSavedGames();
  await Promise.all(
    games
      .filter((g) => g.sharedGameId === sharedGameId)
      .map((g) => clearGamePublished(g.id)),
  );
  return { ok: true };
}

/**
 * Records that the member accepted the terms version `termsVersion`, the one
 * the form showed (`POST /terms-acceptance`). `termsVersionMismatch` when a
 * newer version has been deployed meanwhile: nothing is recorded, and the
 * form reads the current version again.
 */
export async function acceptTerms(
  termsVersion: string,
): Promise<{ readonly ok: true } | PublishFailure> {
  const body: MobileTermsAcceptanceRequest = { termsVersion };
  const result = await write("/terms-acceptance", { method: "POST", body });
  return "error" in result ? result : { ok: true };
}

/** The server's refusal of a member who has not accepted the current terms. */
export const TERMS_REQUIRED_ERROR = "moderation.termsAcceptanceRequired";

/** Server codes → their words under `sharedGames.publish.errors.*`. */
type PublishErrorWord =
  | "inappropriate"
  | "termsRequired"
  | "invalidTitle"
  | "invalidDescription"
  | "profileRequired"
  | "signedOut"
  | "forbidden"
  | "rateLimited"
  | "notFound"
  | "offline"
  | "generic";

const ERROR_WORDS: ReadonlyMap<string, PublishErrorWord> = new Map<
  string,
  PublishErrorWord
>([
  ["moderation.inappropriateContent", "inappropriate"],
  [TERMS_REQUIRED_ERROR, "termsRequired"],
  ["termsVersionMismatch", "termsRequired"],
  ["invalid_title", "invalidTitle"],
  ["invalid_description", "invalidDescription"],
  ["profileRequired", "profileRequired"],
  ["signedOut", "signedOut"],
  ["forbidden", "forbidden"],
  ["banned", "forbidden"],
  ["rateLimited", "rateLimited"],
  ["notFound", "notFound"],
  ["offline", "offline"],
]);

export type PublishErrorKey = `sharedGames.publish.errors.${PublishErrorWord}`;

/**
 * The dictionary key of the words for a publish, edit or withdrawal failure.
 * Every code without words of its own (`illegal_moves`, `invalid_engine`,
 * `serverError`, …) reads as `generic`: the game is the device's own record,
 * so the player can do nothing about it but try again.
 *
 * Produces one of sharedGames.publish.errors.{inappropriate,termsRequired,
 * invalidTitle,invalidDescription,profileRequired,signedOut,forbidden,
 * rateLimited,notFound,offline,generic}.
 */
export function publishErrorKey(code: string): PublishErrorKey {
  return `sharedGames.publish.errors.${ERROR_WORDS.get(code) ?? "generic"}`;
}
