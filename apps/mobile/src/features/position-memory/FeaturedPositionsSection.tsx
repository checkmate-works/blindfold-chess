import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  BOARD_THUMB_SIZE,
  BoardThumb,
  ListRow,
  ListSection,
  SkeletonListSection,
} from "../../components";
import { useFocusedRead } from "../../lib/use-focused-read";
import {
  fetchMemoryPositionList,
  type MemoryPositionSummary,
} from "./memory-positions-api";

/** Placeholder rows while the problems load. */
const SKELETON_ROWS = 3;

/**
 * The featured position-memory problems on the setup screen: the ones the
 * operators picked from the web's user-made problems, each row led by its
 * position and opening the problem's page — the puzzle list's featured
 * section, row for row. The app does not list the whole user-submitted pool,
 * so it shows no unmoderated user content (apps/mobile/CLAUDE.md).
 *
 * Read again on every focus, as the puzzle list is, so a problem featured or
 * withdrawn since shows up on the way back from a run. A failed read keeps
 * the problems an earlier one brought.
 */
export function FeaturedPositionsSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const { result } = useFocusedRead<MemoryPositionSummary[]>(
    "featured-memory-positions",
    fetchMemoryPositionList,
  );

  if (result === null) {
    // Rows of the list's own shape, so the setup screen above the footer
    // does not grow when the problems arrive.
    return (
      <SkeletonListSection
        title={t("positionMemory.list.featured")}
        footer={t("positionMemory.list.moreOnWeb")}
        rows={SKELETON_ROWS}
        collection
        leadingSize={BOARD_THUMB_SIZE}
      />
    );
  }

  return (
    <ListSection
      title={t("positionMemory.list.featured")}
      footer={t("positionMemory.list.moreOnWeb")}
      collection
    >
      {typeof result === "string" ? (
        <ListRow title={t("positionMemory.list.loadFailed")} />
      ) : result.length === 0 ? (
        <ListRow title={t("positionMemory.list.empty")} />
      ) : (
        result.map((position) => (
          <ListRow
            key={position.id}
            testID={`memory-position-${position.id}`}
            leading={<BoardThumb fen={position.fen} />}
            title={position.title}
            onPress={() =>
              router.push({
                pathname: "/practice/position-memory/[id]",
                params: { id: position.id, title: position.title },
              })
            }
          />
        ))
      )}
    </ListSection>
  );
}
