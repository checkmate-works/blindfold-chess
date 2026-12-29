import Ionicons from "@react-native-vector-icons/ionicons";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { CastlingRights } from "@blindfold-chess/features/chess-core/fen-fields";

import { ListRow, ListSection, SelectRow } from "../../../components";
import { fontWeight, spacing, useTheme } from "../../../theme";
import type { CastlingRight } from "../hooks/usePositionStart";

/** The four rights, in the order the web's position form lists them. */
const CASTLING_ROWS: readonly { right: CastlingRight; labelKey: string }[] = [
  { right: "K", labelKey: "aiGame.starts.position.whiteKingside" },
  { right: "Q", labelKey: "aiGame.starts.position.whiteQueenside" },
  { right: "k", labelKey: "aiGame.starts.position.blackKingside" },
  { right: "q", labelKey: "aiGame.starts.position.blackQueenside" },
];

/** The en-passant choice that means no target square. */
const NO_TARGET = "-";

type Props = {
  readonly castling: CastlingRights;
  /** The rights the placement supports; the others cannot be turned on. */
  readonly castlingAvailability: CastlingRights;
  readonly onCastlingChange: (right: CastlingRight, on: boolean) => void;
  /** The chosen target square, or `-`. */
  readonly enPassant: string;
  /** The target squares the pawns on the board allow. */
  readonly enPassantSquares: readonly string[];
  readonly onEnPassantChange: (square: string) => void;
};

/**
 * The castling rights and the en-passant target of a set-up position,
 * behind one row that opens and closes them, as the web's position form
 * keeps them in a closed "Advanced settings" panel: most positions set up
 * to play from need neither, and the board and side to move come first.
 *
 * @description
 * A right whose king or rook is not on its home square has its switch
 * greyed out and cannot be turned on, and the target square offers only
 * the squares a pawn of the side that just moved could have skipped; with
 * none, the row only shows "None". What the board allows is decided by the
 * shared `getCastlingAvailability` and `getEnPassantAvailability`, the
 * functions the web form uses.
 *
 * The switch row is drawn here rather than with `SwitchRow`, which has no
 * disabled state.
 */
export function PositionDetails({
  castling,
  castlingAvailability,
  onCastlingChange,
  enPassant,
  enPassantSquares,
  onEnPassantChange,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const label = t("aiGame.starts.position.details");

  return (
    <View style={styles.container}>
      <ListSection>
        <Pressable
          onPress={() => setExpanded((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded }}
          style={({ pressed }) => [
            styles.row,
            pressed && { backgroundColor: colors.muted },
          ]}
          testID="position-details-toggle"
        >
          <Text style={[styles.label, { color: colors.foreground }]}>
            {label}
          </Text>
          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={18}
            color={colors.mutedForeground}
          />
        </Pressable>
      </ListSection>
      {expanded && (
        <>
          <ListSection title={t("aiGame.starts.position.castling")}>
            {CASTLING_ROWS.map(({ right, labelKey }) => (
              <CastlingSwitchRow
                key={right}
                label={t(labelKey)}
                value={castling[right]}
                disabled={!castlingAvailability[right]}
                onChange={(on) => onCastlingChange(right, on)}
                testID={`position-castling-${right}`}
              />
            ))}
          </ListSection>
          <ListSection>
            {enPassantSquares.length > 0 ? (
              <SelectRow
                label={t("aiGame.starts.position.enPassant")}
                options={[NO_TARGET, ...enPassantSquares]}
                value={enPassant}
                onChange={onEnPassantChange}
                formatOption={(square) =>
                  square === NO_TARGET
                    ? t("aiGame.starts.position.none")
                    : square
                }
                optionTestID="position-en-passant"
                testID="position-en-passant"
              />
            ) : (
              <ListRow
                title={t("aiGame.starts.position.enPassant")}
                value={t("aiGame.starts.position.none")}
                testID="position-en-passant"
              />
            )}
          </ListSection>
        </>
      )}
    </View>
  );
}

function CastlingSwitchRow({
  label,
  value,
  disabled,
  onChange,
  testID,
}: {
  label: string;
  value: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessible
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.muted },
        disabled && styles.disabled,
      ]}
      testID={testID}
    >
      <Text
        style={[styles.label, styles.switchLabel, { color: colors.foreground }]}
      >
        {label}
      </Text>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Switch
          accessible={false}
          value={value}
          disabled={disabled}
          onValueChange={onChange}
          // The same track as `SwitchRow`: the brand blue (`ring`), on
          // which the OS's white thumb stays visible in both schemes.
          trackColor={{ true: colors.ring, false: colors.muted }}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  // `SwitchRow`'s measurements, so the rows match the settings screens'.
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    minHeight: 52,
    gap: spacing.md,
  },
  label: {
    fontSize: 15,
    fontWeight: fontWeight.medium,
  },
  switchLabel: {
    flex: 1,
  },
  disabled: {
    opacity: 0.5,
  },
});
