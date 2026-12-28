import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { PositionDraftSyncStatus } from "@blindfold-chess/features/position-draft";

import { Button } from "../../components/Button";
import { useFontScale } from "../../layout/use-font-scale";
import { useLiveRegion } from "../../lib/live-region";
import {
  controlLabel,
  controlSize,
  fontSize,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";

/**
 * Draft Status Line (下書きの保存状態): the one line at the top of each
 * screen that writes a problem, saying whether what is on the screen is kept.
 *
 * Those screens have no save button, since the draft saves itself, so this
 * line is the only place the player can see that it did, or that it did not
 * and why.
 *
 * The line comes and goes with every save, above everything the player is
 * working on, so its row holds the height of its tallest usual content (the
 * Retry button, at the player's text size) from the first frame, also while
 * `idle` draws nothing. Without that the board under it would move while a
 * finger is on it. Only a message that wraps past that height grows the row.
 *
 * Retry is drawn only where pressing it can help: the save is waiting on
 * the device for a connection, or it failed. A conflict is settled by
 * choosing a version, which sending the same save again would not do.
 *
 * VoiceOver is told how a save ended, not that one started (`saving`):
 * saves start by themselves every few seconds while the player edits, and
 * the start asks nothing of them.
 */
export function DraftStatusLine({
  status,
  errorMessage,
  onRetry,
}: {
  status: PositionDraftSyncStatus;
  /** The translated reason, drawn while `status` is "error". Without it a general line stands in. */
  errorMessage?: string | null;
  /** Tries the save again. Without it no Retry button is drawn. */
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const fontScale = useFontScale();

  // positionCompose.status.{saving,saved,pendingLocal,conflict,error}
  const message =
    status === "idle"
      ? null
      : status === "error" && errorMessage
        ? errorMessage
        : t(`positionCompose.status.${status}`);
  const liveRegion = useLiveRegion(status === "saving" ? null : message);

  const needsAttention = status === "error" || status === "conflict";
  const canRetry = status === "error" || status === "pendingLocal";

  return (
    <View
      style={[styles.row, { minHeight: rowMinHeight(fontScale) }]}
      testID="draft-status"
    >
      {/* The region is the text's own box, mounted in every state: Android
          reads changes inside a region that is already there, and the Retry
          button beside it is not part of the message. */}
      <View style={styles.message} {...liveRegion}>
        {message !== null && (
          <Text
            style={[
              styles.text,
              {
                color: needsAttention
                  ? colors.destructive
                  : colors.mutedForeground,
              },
            ]}
          >
            {message}
          </Text>
        )}
      </View>
      {canRetry && onRetry && (
        <Button
          title={t("positionCompose.status.retry")}
          onPress={onRetry}
          variant="ghost"
          size="sm"
          testID="draft-status-retry"
        />
      )}
    </View>
  );
}

/** The height of a small `Button` (label, padding, 1px border) at this text size. */
function rowMinHeight(fontScale: number): number {
  return Math.max(
    touchTarget.actionSize,
    controlLabel.lineHeight * fontScale +
      2 * controlSize.sm.paddingVertical +
      2,
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  message: {
    flex: 1,
  },
  text: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
