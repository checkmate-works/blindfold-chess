import type {
  MobilePositionTagsResponse,
  MobilePositionTheme,
} from "@blindfold-chess/features/mobile-api";

import { isRecord } from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";
import { asChunkSummary } from "../chunks/chunks-api";

/**
 * A theme as the picker draws it, or `null` for one it could not draw or
 * save. A definition of the wrong type costs only the definition: the theme
 * can still be chosen by its name.
 */
export function asTheme(value: unknown): MobilePositionTheme | null {
  if (!isRecord(value)) return null;
  const { id, slug, label, category, definition } = value;
  if (
    typeof id !== "string" ||
    typeof slug !== "string" ||
    typeof label !== "string" ||
    typeof category !== "string"
  ) {
    return null;
  }
  return {
    id,
    slug,
    label,
    category,
    definition: typeof definition === "string" ? definition : null,
  };
}

/**
 * The tags of the composer (`GET /position-tags`): every theme, named in
 * `locale`, and those of `chunkIds` the viewer may be shown. Never rejects.
 *
 * The server leaves out a chunk the viewer may not see (its author blocked,
 * its text not yet checked, reported by the viewer) without saying so, so an
 * id missing from the answer is ordinary, not a failure. An entry of the
 * wrong shape is dropped the same way, so that one bad row does not take the
 * whole picker away.
 */
export async function fetchPositionTags(
  locale: string,
  chunkIds: readonly string[],
): Promise<MobilePositionTagsResponse | "failed"> {
  const chunks =
    chunkIds.length === 0
      ? ""
      : `&chunkIds=${chunkIds.map(encodeURIComponent).join(",")}`;
  const result = await readMobileJson(
    `/position-tags?locale=${encodeURIComponent(locale)}${chunks}`,
  );
  if ("error" in result) return "failed";
  const { body } = result;
  if (
    !isRecord(body) ||
    !Array.isArray(body.themes) ||
    !Array.isArray(body.chunks)
  ) {
    return "failed";
  }
  return {
    themes: body.themes.flatMap((theme: unknown) => asTheme(theme) ?? []),
    chunks: body.chunks.flatMap(
      (chunk: unknown) => asChunkSummary(chunk) ?? [],
    ),
  };
}
