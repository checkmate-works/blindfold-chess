import { BoardThumb, ListRow } from "../../components";
import type { Opening } from "./topics-api";

/**
 * An opening's row: the position it reaches, its name, its ECO code and
 * the moves. All of it is the operator's list, no member's content.
 */
export function OpeningRow({
  opening,
  onPress,
}: {
  opening: Opening;
  onPress: () => void;
}) {
  return (
    <ListRow
      leading={<BoardThumb fen={opening.fen} />}
      title={opening.name}
      subtitle={`${opening.ecoCode} · ${opening.pgn}`}
      onPress={onPress}
      testID={`opening-${opening.slug}`}
    />
  );
}
