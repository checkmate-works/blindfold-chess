import { Children, isValidElement } from "react";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useLayoutClass } from "../layout";
import type { LayoutClass } from "../layout";

/** How many columns a collection has in a window of `layoutClass`. */
export function collectionColumns(layoutClass: LayoutClass): 1 | 2 {
  return layoutClass === "regular" ? 2 : 1;
}

/** `items` cut into rows of `columns`, in reading order. */
export function collectionRows<T>(items: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += columns) {
    rows.push(items.slice(i, i + columns));
  }
  return rows;
}

/**
 * The number of columns a collection has in the current window. For the
 * shared parts that lay a collection out (`CollectionGrid`, `ListSection`
 * with `collection`), so that every list in the app turns to two columns at
 * the same width.
 */
export function useCollectionColumns(): 1 | 2 {
  return collectionColumns(useLayoutClass());
}

type Props = {
  children: ReactNode;
  /** The space between cards, across and down. */
  gap: number;
};

/**
 * A collection of cards: one column in a compact window, two in a regular
 * one (a tablet, the wide side of a split screen), filled in reading order
 * — left to right, then down — so the first cards stay at the top whatever
 * the column count.
 *
 * The cards of a row are as tall as the tallest of them, so a row's frames
 * line up. A last row with one card leaves the other half empty rather than
 * stretching the card: a card twice as wide as its neighbours would read as
 * a different kind of item.
 *
 * Put it in a screen whose column is wide (`Screen` / `TabScrollView` with
 * `wide`): in the ordinary 640 column two columns are narrower than a
 * phone's one.
 */
export function CollectionGrid({ children, gap }: Props) {
  const columns = useCollectionColumns();
  const items = Children.toArray(children).filter(isValidElement);
  if (columns === 1) {
    return <View style={{ gap }}>{items}</View>;
  }
  return (
    <View style={{ gap }}>
      {collectionRows(items, columns).map((row) => (
        <View key={row[0]?.key} style={[styles.row, { gap }]}>
          {row.map((item) => (
            <View key={item.key} style={styles.cell}>
              {item}
            </View>
          ))}
          {row.length < columns && <View style={styles.cell} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
  },
  // `minWidth: 0` lets a cell shrink below its content's width, so a long
  // title wraps inside its half instead of pushing the other half out.
  cell: {
    flex: 1,
    minWidth: 0,
  },
});
