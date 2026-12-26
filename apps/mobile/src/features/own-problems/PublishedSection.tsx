import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { PracticeIcon } from "@blindfold-chess/icons";

import {
  LIST_ICON_SIZE,
  ListIcon,
  ListRow,
  ListSection,
  SkeletonListSection,
  useListIconGlyph,
} from "../../components";
import {
  OWN_PROBLEM_ROUTES,
  fetchPublishedCounts,
  type PublishedCounts,
} from "./own-problems-api";

/** Holds a count's place until it is known, and when it cannot be read. */
const NO_COUNT = "–";

/**
 * My Page's "Published" section: the viewer's puzzles, position-memory
 * problems, games and chunks, each row with how many there are and leading to its
 * list (the web mypage's links to the member's own problems).
 *
 * @description
 * One row per kind rather than one row for all: the counts are seen without
 * opening anything, and the games already have a list of their own
 * (`/play/shared/mine`), whose rows are drawn differently.
 *
 * The rows work whether or not the counts can be read, so a failed read
 * shows no error; it leaves the last counts, or a dash. They are read again
 * on every focus, as a game may just have been published or withdrawn.
 *
 * Drafts have no row here: a puzzle's are opened from the list its row leads
 * to (`OwnProblemsList`). Posts under topics are left out because the app has
 * no topics.
 */
export function PublishedSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const [counts, setCounts] = useState<PublishedCounts | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void fetchPublishedCounts().then((result) => {
        if (active && result !== "failed") setCounts(result);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  const valueOf = (kind: keyof PublishedCounts) =>
    counts?.[kind] === undefined ? NO_COUNT : String(counts[kind]);

  return (
    <ListSection title={t("mypage.published.title")}>
      <ListRow
        leading={<PracticeTile name="puzzle" />}
        title={t("mypage.published.puzzles")}
        value={valueOf("puzzles")}
        onPress={() =>
          router.push(`${OWN_PROBLEM_ROUTES.puzzle.practice}/mine`)
        }
        testID="mypage-published-puzzles"
      />
      <ListRow
        leading={<PracticeTile name="position_memory" />}
        title={t("mypage.published.memoryPositions")}
        value={valueOf("memoryPositions")}
        onPress={() =>
          router.push(`${OWN_PROBLEM_ROUTES.memoryPosition.practice}/mine`)
        }
        testID="mypage-published-memory-positions"
      />
      <ListRow
        leading={<ListIcon ionicon="flag-outline" />}
        title={t("mypage.published.games")}
        value={valueOf("games")}
        onPress={() => router.push("/play/shared/mine")}
        testID="mypage-published-games"
      />
      <ListRow
        leading={<ListIcon ionicon="extension-puzzle-outline" />}
        title={t("chunks.title")}
        value={valueOf("chunks")}
        onPress={() => router.push("/chunks/mine")}
        testID="mypage-published-chunks"
      />
    </ListSection>
  );
}

/** The section's placeholder while the account loads. */
export function PublishedSectionSkeleton() {
  const { t } = useTranslation();
  return (
    <SkeletonListSection
      title={t("mypage.published.title")}
      rows={4}
      leadingSize={LIST_ICON_SIZE}
    />
  );
}

/** The practice's own drawing on the grey tile My Page's other rows have. */
function PracticeTile({ name }: { name: "puzzle" | "position_memory" }) {
  const glyph = useListIconGlyph("neutral");
  return (
    <ListIcon>
      <PracticeIcon name={name} size={20} color={glyph} />
    </ListIcon>
  );
}
