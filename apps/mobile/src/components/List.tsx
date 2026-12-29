import Ionicons from "@react-native-vector-icons/ionicons";
import type { IoniconsIconName } from "@react-native-vector-icons/ionicons";
import { Children, Fragment, isValidElement } from "react";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

import {
  useTheme,
  fontWeight,
  spacing,
  borderRadius,
  type ThemeColors,
} from "../theme";
import { useContentWidth, useFontScale } from "../layout";
import { collectionRows, useCollectionColumns } from "./CollectionGrid";
import { CardCaption } from "./CardCaption";
import { EXTERNAL_LINK_ICON } from "./external-link-icon";
import { SectionTitle } from "./SectionTitle";

type ListSectionProps = {
  /** The section's heading, drawn as a `SectionTitle`. */
  title?: string;
  /**
   * A small caption inside the panel, above the first row, in place of
   * `title`: for a list among cards that caption themselves the same way.
   */
  eyebrow?: string;
  /** Explanatory text under the group. */
  footer?: string;
  /**
   * The rows are the items of a collection (puzzles, saved games) rather
   * than a menu or a form: in a regular window they fill two columns on the
   * panel, in reading order, split by a vertical separator. Give it on a
   * screen whose column is wide (`Screen` with `wide`).
   */
  collection?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * A grouped list: rows on one rounded panel, a heading above and an optional
 * note below — the inset-grouped list of the iOS Settings app, which Android
 * apps use in the same shape for settings and menus.
 *
 * The heading is a `SectionTitle` flush with the panel's edge, 12 above the
 * panel. The panel is white with a 1px `panelBorder` and a 12pt corner; rows
 * are split by a 1px `rowSeparator` spanning the panel's full width (a full
 * 1px rather than a hairline, which vanishes on white on some devices).
 * Separators are inserted between the children here so rows do not need to
 * know whether they are last. With `collection` the same panel holds its
 * rows two abreast in a regular window; one panel rather than two side by
 * side, so the list stays one list with one heading and one footer.
 *
 * `eyebrow` is for a list that sits among cards rather than among other
 * lists: a card captions itself inside the frame in 12pt bold grey
 * (`CardCaption`), as home's announcements do among home's cards.
 * A `SectionTitle` over that one list would make it the only block on home
 * headed like a screen section. The eyebrow is the cards' caption, drawn at
 * the panel's top-left inside its padding, with no separator under it: it
 * names the rows, it is not one of them.
 */
export function ListSection({
  title,
  eyebrow,
  footer,
  collection = false,
  children,
  style,
}: ListSectionProps) {
  const { colors } = useTheme();
  const collectionColumnCount = useCollectionColumns();
  const columns = collection ? collectionColumnCount : 1;
  const items = Children.toArray(children).filter(isValidElement);
  const columnSeparator = (
    <View
      style={[styles.columnSeparator, { backgroundColor: colors.rowSeparator }]}
    />
  );
  // One row of the panel per item, or per pair of items side by side.
  const rows =
    columns === 1
      ? items
      : collectionRows(items, columns).map((cells) => (
          <View key={cells[0]?.key} style={styles.cells}>
            {cells.map((cell, index) => (
              <Fragment key={cell.key}>
                {index > 0 && columnSeparator}
                <View style={styles.cell}>{cell}</View>
              </Fragment>
            ))}
            {cells.length < columns && (
              <>
                {columnSeparator}
                <View style={styles.cell} />
              </>
            )}
          </View>
        ));

  return (
    <View style={style}>
      {title ? (
        <SectionTitle style={styles.sectionTitle}>{title}</SectionTitle>
      ) : null}
      <View
        style={[
          styles.panel,
          { backgroundColor: colors.card, borderColor: colors.panelBorder },
        ]}
      >
        {eyebrow ? (
          <CardCaption style={styles.eyebrow}>{eyebrow}</CardCaption>
        ) : null}
        {rows.map((row, index) => (
          <Fragment key={row.key ?? index}>
            {index > 0 && (
              <View
                style={[
                  styles.separator,
                  { backgroundColor: colors.rowSeparator },
                ]}
              />
            )}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? (
        <Text style={[styles.footer, { color: colors.mutedForeground }]}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

type ListRowProps = {
  title: string;
  subtitle?: string;
  /**
   * A small mark before the subtitle, on its line: the streak's flame
   * (`StreakFlame`) before "5-day streak". Drawn only with a subtitle.
   */
  subtitleLeading?: ReactNode;
  /**
   * A last line of marks and figures under the subtitle (a problem's likes
   * and comments). It is not read out on its own: name it in
   * `accessibilityLabel`. `LIST_FOOTNOTE_LINE` tall in the placeholder.
   */
  footnote?: ReactNode;
  /** Leading element: usually a `ListIcon`. */
  leading?: ReactNode;
  /** A value shown at the trailing edge, before the chevron. */
  value?: string;
  /**
   * An element in the value's place, before the accessory: a mark rather
   * than text, such as a `DoneMark`. Drawn after `value` when a row has
   * both.
   */
  trailing?: ReactNode;
  /** Trailing accessory. Rows with `onPress` default to a chevron. */
  accessory?: "chevron" | "check" | "none" | "external";
  onPress?: () => void;
  /**
   * A secondary action on press-and-hold (deleting the row's item). Give
   * `longPressLabel` with it: a screen reader cannot hold, so the action is
   * also offered as one of the row's accessibility actions under that name.
   */
  onLongPress?: () => void;
  longPressLabel?: string;
  disabled?: boolean;
  /**
   * What a screen reader says for the whole row, in place of its visible
   * texts read in turn. For a row whose value is a mark or bare numbers
   * (a `DoneMark`, "2 / 5"), which say nothing on their own; it replaces
   * the title too, so it names the row as well as the value. Without it the
   * row reads its title, subtitle and value.
   */
  accessibilityLabel?: string;
  testID?: string;
};

/**
 * One row of a `ListSection`: title (and subtitle), optional leading icon,
 * trailing value or element, and accessory. Pressing paints the row
 * `colors.muted`; the row itself never moves, scales or fades, matching the
 * app's flat rule.
 *
 * @description
 * Sizes: title 15pt, subtitle 13pt (line height 18), value 15pt; padding 14
 * vertical / 16 horizontal, gap 12, at least 52 tall. The title is 600 on a
 * row that can be pressed and 500 on one that only shows information, so a
 * tappable row reads as one before it is touched.
 */
export function ListRow({
  title,
  subtitle,
  subtitleLeading,
  footnote,
  leading,
  value,
  trailing,
  accessory,
  onPress,
  onLongPress,
  longPressLabel,
  disabled = false,
  accessibilityLabel,
  testID,
}: ListRowProps) {
  const { colors } = useTheme();
  const width = useContentWidth();
  const fontScale = useFontScale();
  const stackedValue = fontScale >= 1.3 || width < 360;
  const shownAccessory = accessory ?? (onPress ? "chevron" : "none");

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled || (!onPress && !onLongPress)}
      accessibilityActions={
        onLongPress && longPressLabel
          ? [{ name: "longpress", label: longPressLabel }]
          : undefined
      }
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "longpress") onLongPress?.();
      }}
      testID={testID}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected: shownAccessory === "check" }}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.muted },
        disabled && styles.disabled,
      ]}
    >
      {leading}
      <View style={styles.texts}>
        <Text
          style={[
            styles.title,
            onPress ? styles.titlePressable : styles.titleStatic,
            { color: colors.foreground },
          ]}
        >
          {title}
        </Text>
        {subtitle && subtitleLeading ? (
          <View style={styles.subtitleRow}>
            {subtitleLeading}
            <Text
              style={[
                styles.subtitle,
                styles.subtitleText,
                { color: colors.mutedForeground },
              ]}
            >
              {subtitle}
            </Text>
          </View>
        ) : subtitle ? (
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
            {subtitle}
          </Text>
        ) : null}
        {footnote}
        {value && stackedValue ? (
          <Text style={[styles.value, { color: colors.mutedForeground }]}>
            {value}
          </Text>
        ) : null}
      </View>
      {value && !stackedValue ? (
        <Text
          style={[
            styles.value,
            styles.trailingValue,
            { color: colors.mutedForeground },
          ]}
        >
          {value}
        </Text>
      ) : null}
      {trailing}
      {shownAccessory === "chevron" && (
        <Ionicons
          accessible={false}
          importantForAccessibility="no"
          name="chevron-forward"
          size={18}
          color={colors.mutedForeground}
        />
      )}
      {shownAccessory === "external" && (
        <Ionicons
          accessible={false}
          importantForAccessibility="no"
          name={EXTERNAL_LINK_ICON}
          size={18}
          color={colors.mutedForeground}
        />
      )}
      {shownAccessory === "check" && (
        <Ionicons
          accessible={false}
          importantForAccessibility="no"
          name="checkmark"
          size={20}
          color={colors.primary}
        />
      )}
    </Pressable>
  );
}

type ListIconProps = {
  /** An Ionicons name for the tile's icon. */
  ionicon?: IoniconsIconName;
  /**
   * The tile's colour. `neutral` (the default) is a grey tile with a
   * text-coloured glyph, for settings and the like. `blue` and `purple` are
   * a pale tile of the accent with the glyph in it, never a solid fill,
   * which would read as a button: blue for what the app teaches or drills
   * (a practice, a rank's guide), purple for the articles beside them.
   * A picture passed as `children` takes its colour from
   * `useListIconGlyph`.
   */
  tone?: ListIconTone;
  /**
   * A solid tile colour with a white glyph, in place of `tone`: for a tile
   * that marks a state (a won game, a record) rather than a kind of row.
   */
  tint?: string;
  /** A picture of its own instead (a chess piece icon), about 20pt. */
  children?: ReactNode;
};

export type ListIconTone = "neutral" | "blue" | "purple";

/** The fill and glyph colours of each `ListIconTone`. */
function toneColors(tone: ListIconTone, colors: ThemeColors) {
  switch (tone) {
    case "blue":
      return { fill: colors.accentBlueSoft, glyph: colors.accentBlue };
    case "purple":
      return { fill: colors.listIconPurpleSoft, glyph: colors.listIconPurple };
    case "neutral":
      return { fill: colors.secondary, glyph: colors.foreground };
  }
}

/** The glyph colour of `tone`, for a picture drawn as `ListIcon`'s children. */
export function useListIconGlyph(tone: ListIconTone): string {
  const { colors } = useTheme();
  return toneColors(tone, colors).glyph;
}

/**
 * `ListIcon`'s side, in points, for a placeholder or an empty slot that
 * holds a tile's room.
 */
export const LIST_ICON_SIZE = 32;

/** The rounded square tile at the leading edge of a list row. */
export function ListIcon({
  ionicon,
  tone = "neutral",
  tint,
  children,
}: ListIconProps) {
  const { colors } = useTheme();
  const { fill, glyph } = tint
    ? { fill: tint, glyph: "#ffffff" }
    : toneColors(tone, colors);
  return (
    <View
      style={[styles.icon, { backgroundColor: fill }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children ? (
        children
      ) : ionicon ? (
        <Ionicons
          accessible={false}
          importantForAccessibility="no"
          name={ionicon}
          size={18}
          color={glyph}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    marginBottom: 12,
  },
  panel: {
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  // The cards' caption (RankGoalCard, DailyPuzzleCard): 12pt bold, 16 in
  // from the panel's top-left. The first row brings 14 of its own padding,
  // so the caption pulls it up to sit 8 above the row's title.
  eyebrow: {
    paddingTop: spacing.md,
    paddingHorizontal: 16,
    marginBottom: -6,
  },
  separator: {
    height: 1,
  },
  cells: {
    flexDirection: "row",
  },
  // `minWidth: 0` lets a half shrink below its content's width, so a long
  // title wraps inside it. The row inside is centred when its neighbour is
  // the taller of the two.
  cell: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  columnSeparator: {
    width: 1,
  },
  footer: {
    marginTop: spacing.xs + 2,
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 52,
  },
  disabled: {
    opacity: 0.5,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 15,
  },
  titlePressable: {
    fontWeight: fontWeight.semibold,
  },
  titleStatic: {
    fontWeight: fontWeight.medium,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  subtitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  subtitleText: {
    flexShrink: 1,
  },
  value: {
    fontSize: 15,
  },
  trailingValue: {
    maxWidth: "45%",
    flexShrink: 1,
    textAlign: "right",
  },
  icon: {
    width: LIST_ICON_SIZE,
    height: LIST_ICON_SIZE,
    borderRadius: borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
});
