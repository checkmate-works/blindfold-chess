import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import type {
  MobileChunkSummary,
  MobilePositionTagsResponse,
  MobilePositionTheme,
} from "@blindfold-chess/features/mobile-api";

import { fetchPositionTags } from "./position-tags-api";

/** The themes per language, once read. */
const themesByLocale = new Map<string, readonly MobilePositionTheme[]>();
/** The reads of the themes alone under way, which screens share. */
const themeReads = new Map<
  string,
  Promise<MobilePositionTagsResponse | "failed">
>();

async function readTags(
  locale: string,
  chunkIds: readonly string[],
): Promise<MobilePositionTagsResponse | "failed"> {
  const tags = await fetchPositionTags(locale, chunkIds);
  if (tags !== "failed" && tags.themes.length > 0) {
    themesByLocale.set(locale, tags.themes);
  }
  return tags;
}

function readThemes(
  locale: string,
): Promise<MobilePositionTagsResponse | "failed"> {
  const underWay = themeReads.get(locale);
  if (underWay) return underWay;
  const read = readTags(locale, []).finally(() => themeReads.delete(locale));
  themeReads.set(locale, read);
  return read;
}

const NO_THEMES: readonly MobilePositionTheme[] = [];
const NO_CHUNKS: ReadonlyMap<string, MobileChunkSummary> = new Map();

type Answer = {
  readonly request: string;
  /** `null`: the read failed. */
  readonly chunksById: ReadonlyMap<string, MobileChunkSummary> | null;
};

export type PositionTags = {
  readonly status: "loading" | "ready" | "failed";
  readonly themes: readonly MobilePositionTheme[];
  /** Those of the ids asked for that the viewer may be shown. */
  readonly chunksById: ReadonlyMap<string, MobileChunkSummary>;
  /** Tries again after a failure. */
  readonly reload: () => void;
};

/**
 * The tags the puzzle form draws: every theme, and the chunks of `chunkIds`.
 *
 * The two are kept differently because they are different kinds of data. The
 * themes are a fixed list the operator maintains, so they are read once per
 * language and shared by the form and its picker for as long as the app
 * runs. A chunk is another member's text, which the viewer may stop being
 * allowed to see at any time: they open its page from the picker, report it
 * or block its author, and come back. So chunks are never kept outside the
 * screen that asked, and are asked for again each time it comes into focus.
 *
 * With no `chunkIds` and the themes known there is nothing to ask, and the
 * status is `ready` from the first frame. A read again that fails keeps what
 * is shown.
 */
export function usePositionTags(chunkIds: readonly string[]): PositionTags {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  const ids = chunkIds.join(",");
  const request = `${locale}|${ids}`;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (ids === "" && themesByLocale.has(locale)) return;
      let active = true;
      void (
        ids === "" ? readThemes(locale) : readTags(locale, ids.split(","))
      ).then((tags) => {
        if (!active) return;
        const chunksById =
          tags === "failed"
            ? null
            : new Map(tags.chunks.map((chunk) => [chunk.id, chunk]));
        setAnswer((prev) =>
          chunksById === null &&
          prev?.request === request &&
          prev.chunksById !== null
            ? prev
            : { request, chunksById },
        );
      });
      return () => {
        active = false;
      };
      // `attempt` reads again after a failure.
    }, [ids, locale, request, attempt]), // oxlint-disable-line react/exhaustive-deps
  );

  const reload = useCallback(() => {
    setAnswer(null);
    setAttempt((n) => n + 1);
  }, []);

  const themes = themesByLocale.get(locale);
  const answered = answer?.request === request ? answer : null;
  const status =
    ids === "" && themes !== undefined
      ? "ready"
      : answered === null
        ? "loading"
        : answered.chunksById === null
          ? "failed"
          : "ready";
  return {
    status,
    themes: themes ?? NO_THEMES,
    // While other ids are being read, the ones known already stay drawn.
    chunksById: answer?.chunksById ?? NO_CHUNKS,
    reload,
  };
}
