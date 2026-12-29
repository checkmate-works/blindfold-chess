/**
 * Position Tags for the App (アプリ向けタグ候補) — what the app's puzzle form
 * needs to show its tags (`GET /api/mobile/v1/position-tags`): every theme,
 * and the chunks the form already holds.
 *
 * @design Themes whole, chunks by id
 * Themes are glossary terms the operator maintains, a few dozen rows of fixed
 * data with nothing a member wrote, so all of them are sent at once and to
 * any signed-in user. A chunk's title and description are text a member
 * wrote, so a chunk is sent only under the conditions of every other place
 * the app shows one: its text passed the check, its author can be named, no
 * block either way, no open report by the viewer. Those rules stay in
 * `readMobileChunksByIds`, and this module adds no read of its own that could
 * drift from them. The web form's `getAllAvailableChunkOptions` applies none
 * of them, so its rows must not be sent to the app. Choosing a new chunk goes
 * through the paged list (`GET /api/mobile/v1/chunks`).
 *
 * The chunk list also refuses a signed-in user without a username, who could
 * neither report a chunk nor block its author. The same user gets the themes
 * here, but no chunk.
 *
 * An id that may not be shown is left out without a word: saying why would
 * tell the viewer about a block or a failed check.
 */
import { DEFAULT_LOCALE } from '@/config';
import { isSupportedLocale } from '@blindfold-chess/features/locale';
import type {
  MobileChunkSummary,
  MobilePositionTagsResponse,
  MobilePositionTheme,
} from '@blindfold-chess/features/mobile-api';
import { POSITION_DRAFT_MAX_TAG_IDS } from '@blindfold-chess/features/position-draft';
import type { Locale } from '@blindfold-chess/types';
import 'server-only';

import { userHasProfile } from '@/lib/auth';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { getAllAvailableThemes } from '@/lib/themes/queries';
import type { ThemeOption } from '@/lib/themes/types';
import { isValidUUID } from '@/lib/validations/uuid';

import { readMobileChunksByIds } from './chunks';

/** The `?locale=` the app sent, or the default for a missing or unknown one. */
export function parseTagLocale(value: string | null): Locale {
  return value !== null && isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

/**
 * The ids of a comma-separated `?chunkIds=`, each once, in the order sent.
 * What is not a UUID is dropped, and so is everything past the most tags a
 * draft may hold: one bad id must not cost the form its other tags. Lower
 * case, as the database returns ids, so that a found chunk matches its id.
 */
export function parseChunkIds(value: string | null): string[] {
  const ids = (value ?? '')
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter(isValidUUID);
  return [...new Set(ids)].slice(0, POSITION_DRAFT_MAX_TAG_IDS);
}

/** The chunks of `ids` that `viewerId` may be shown, in the order of `ids`. */
async function readShownChunks(
  viewerId: string,
  ids: readonly string[]
): Promise<MobileChunkSummary[]> {
  if (ids.length === 0 || !(await userHasProfile(viewerId))) return [];
  const found = await readMobileChunksByIds(viewerId, ids, await getBlockedUserIds(viewerId));
  return ids.flatMap((id) => found.get(id) ?? []);
}

/**
 * A theme as the app is sent it, built field by field: the query's example
 * positions and reading are for the web's cards, and would multiply the size
 * of an answer that lists every theme.
 */
export function toMobilePositionTheme(theme: ThemeOption): MobilePositionTheme {
  return {
    id: theme.id,
    slug: theme.slug,
    label: theme.label,
    category: theme.category,
    definition: theme.definition,
  };
}

/** The tag picker's answer for `viewerId`. */
export async function getMobilePositionTags(
  viewerId: string,
  { locale, chunkIds }: { locale: Locale; chunkIds: readonly string[] }
): Promise<MobilePositionTagsResponse> {
  const [themes, chunks] = await Promise.all([
    getAllAvailableThemes(locale),
    readShownChunks(viewerId, chunkIds),
  ]);
  return {
    themes: themes.map(toMobilePositionTheme),
    chunks,
  };
}
