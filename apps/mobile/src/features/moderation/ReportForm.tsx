import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  REPORT_REASONS,
  type ReportReason,
} from "@blindfold-chess/features/mobile-api";

import { FormError, ListRow, ListSection, TextField } from "../../components";
import { fontSize, spacing, useTheme } from "../../theme";
import type { ModerationErrorKey } from "./moderation-errors";

/** What the player has filled in so far. */
export type ReportDraft = {
  readonly reason: ReportReason | null;
  readonly details: string;
};

export const EMPTY_REPORT_DRAFT: ReportDraft = { reason: null, details: "" };

/** The details field's height before it grows with the text: about four lines. */
const DETAILS_MIN_HEIGHT = 96;

type Props = {
  draft: ReportDraft;
  onChange: (draft: ReportDraft) => void;
  /** Words of the last attempt's failure, shown above the send button. */
  error: ModerationErrorKey | null;
};

/**
 * The fields of a report on a member, drawn in `PlayerActionsSheet` in place
 * of its actions: what the report does, the reason (one of seven, the same
 * as the web's report page), and free text for the moderators.
 *
 * The reasons are rows with a check, the platform's single choice in a
 * list, rather than chips: their labels run to several words ("Violence,
 * self-harm, or illegal activity") and read better one per line. The details
 * are optional except for `other`, where the label drops "(optional)". The
 * field has no `maxLength`: text past 1000 characters is refused when sent,
 * with the reason in a `FormError`, instead of being cut where the player
 * cannot see. The send button is the sheet's footer, outside the scrolling
 * body, so it takes the first tap while the keyboard is still up.
 */
export function ReportForm({ draft, onChange, error }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const detailsRequired = draft.reason === "other";

  return (
    <View style={styles.form}>
      <Text style={[styles.description, { color: colors.mutedForeground }]}>
        {t("moderation.report.description")}
      </Text>
      <ListSection title={t("moderation.report.reasonLegend")}>
        {REPORT_REASONS.map((reason) => (
          <ListRow
            key={reason}
            // moderation.report.reasons.{spam,harassment,hate,sexual,violence,privacy,other}
            title={t(`moderation.report.reasons.${reason}`)}
            accessory={draft.reason === reason ? "check" : "none"}
            onPress={() => onChange({ ...draft, reason })}
            testID={`report-reason-${reason}`}
          />
        ))}
      </ListSection>
      <TextField
        label={t(
          detailsRequired
            ? "moderation.report.detailsRequiredLabel"
            : "moderation.report.detailsLabel",
        )}
        value={draft.details}
        onChangeText={(details) => onChange({ ...draft, details })}
        multiline
        textAlignVertical="top"
        style={styles.details}
        testID="report-details"
      />
      {error && <FormError message={t(error)} testID="report-error" />}
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.lg,
  },
  description: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  details: {
    minHeight: DETAILS_MIN_HEIGHT,
  },
});
