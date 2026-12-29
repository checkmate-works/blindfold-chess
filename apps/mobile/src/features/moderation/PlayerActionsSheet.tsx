import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { reportDetailsProblem } from "@blindfold-chess/features/mobile-api";

import {
  BottomSheet,
  Button,
  ListIcon,
  ListRow,
  ListSection,
} from "../../components";
import { openWebPage } from "../../lib/web-pages";
import { useSheetTarget } from "../../lib/use-sheet-target";
import { feedbackColors, fontSize, spacing, useTheme } from "../../theme";
import { blockWithUndo, type ModeratedPlayer } from "./block-actions";
import { sendReport, type ReportTarget } from "./moderation-api";
import {
  moderationErrorKey,
  type ModerationErrorKey,
} from "./moderation-errors";
import { EMPTY_REPORT_DRAFT, ReportForm, type ReportDraft } from "./ReportForm";

export type PlayerActionsSheetProps = {
  /** The member the sheet is about; `null` while it is closed. */
  player: ModeratedPlayer | null;
  /** The sheet asks to be closed: set `player` to `null`. */
  onClose: () => void;
  /** A block landed (from the sheet, or an Undo of an unblock). */
  onBlocked: (userId: string) => void;
  /** A block was taken back by its Undo. */
  onUnblocked: (userId: string) => void;
  /**
   * A report went through (also when the server already had it), with the
   * id it named: the comment's or the game's for a `reportTarget`, the
   * member's otherwise, so the screen can take the reported one off at once.
   */
  onReported?: (targetId: string) => void;
};

/**
 * - `actions` — Report and Block.
 * - `report` — the report form.
 * - `sent` — the report went; the offer to block too, and the contact page.
 */
type Step = "actions" | "report" | "sent";

/** Everything the sheet holds for one opening, reset when it opens again. */
type SheetState = {
  step: Step;
  draft: ReportDraft;
  reportError: ModerationErrorKey | null;
  sending: boolean;
  blocking: boolean;
};

const INITIAL_STATE: SheetState = {
  step: "actions",
  draft: EMPTY_REPORT_DRAFT,
  reportError: null,
  sending: false,
  blocking: false,
};

/**
 * Report or block another member: the sheet behind the "⋯" button beside the
 * name on a member's profile, on another member's comment (under an
 * announcement or on a published game), and on the author line of another
 * member's published game, chunk, puzzle, position-memory problem or article
 * on its page.
 *
 * @description
 * Those are the only entries. A line that shows only a member (a ranking
 * row, a notification) has none: tapping the name or
 * avatar opens the profile, whose report names the same target, the member.
 * A row of a list of published games or of puzzles has none either: tapping
 * it opens the page, which shows the listed title and description and has the
 * "⋯". Nor has any item of the home timeline, a post included: the post's
 * page, one tap away, has it. App Store Guideline 1.2 asks for a way to
 * report and to block, not for an entry on every line.
 *
 * A comment and a game's page keep their own "⋯" because the report then
 * names that comment or game: the moderators receive its text as evidence,
 * it leaves the reporter's screen at once, and the server stops sending it to
 * them. A report from the profile names the person and does not say which
 * post is meant, and free text written by members is where a store review
 * looks for a means of reporting. The entry is a visible button rather than
 * a long press, which a player would not find; a "⋯" on another member's
 * comment does not by itself suggest reporting, as a player's own comment on
 * a published game has one too, for edit and delete.
 *
 * The sheet, titled with the member's name, offers two rows:
 *
 * - **Report** turns the same sheet into a form: one of seven reasons (the
 *   web's), details that `other` requires, at most 1000 characters. It goes
 *   to `POST /reports` as `targetType: "user"`, or, opened from a comment
 *   or a published game, naming that comment or game (the player's
 *   `reportTarget`). Once sent (also when the
 *   server already had the report), the sheet thanks the player, says
 *   reports are reviewed within 24 hours, offers to block the member too,
 *   and links to the contact page in the browser, so the published contact
 *   App Store Guideline 1.2 asks for can be reached from the very screen
 *   that shows other members.
 * - **Block** runs at once, without asking: Undo can take it back, and an
 *   action Undo can take back runs straight away with its Undo in the
 *   notice. The sheet closes and the screen's `ModerationSnackbar` says
 *   "Blocked <name>." with Undo. A failure closes it too and shows the
 *   failure there, where a snackbar can be seen (under the sheet it could
 *   not). Unblocking for good is on the blocked members screen.
 *
 * A comment's "⋯" opens this same sheet rather than a sheet of its own, so
 * the app has one way to report and to block: only what a report names
 * changes. The comment is reported as the comment, so the moderators receive
 * its text as the evidence and act on that post; Block stays on its author,
 * since what the player wants gone is the person, not the one post. The
 * sheet then says it reports the comment (its title, and a line under
 * Report), and `onReported` lets the screen take the comment off at once.
 * A published game's "⋯" works the same way: the report names the game
 * (its title and description are the evidence), Block its author. So does
 * the "⋯" on the author line of a member's article: the report names the
 * article (its title and text are the evidence), Block its author. So does
 * the "⋯" beside the sender of an edit request for the player's own chunk:
 * the report names that request, Block its sender.
 *
 * Nothing in the sheet navigates within the app: the sheet closes itself
 * when its screen loses the focus, and on iOS a root-stack screen pushed
 * from inside a modal opens under it. Opening the browser is not a
 * navigation and leaves the sheet up.
 *
 * The screen renders `ModerationSnackbar` as the last child of its outermost
 * view; the sheet posts its notices there.
 */
export function PlayerActionsSheet({
  player,
  onClose,
  onBlocked,
  onUnblocked,
  onReported,
}: PlayerActionsSheetProps) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();

  // A new opening starts again from the actions.
  const [state, setState] = useState(INITIAL_STATE);
  const [shown] = useSheetTarget(player, () => setState(INITIAL_STATE));
  const update = (patch: Partial<SheetState>) =>
    setState((s) => ({ ...s, ...patch }));

  const block = async () => {
    if (!shown || state.blocking) return;
    update({ blocking: true });
    await blockWithUndo(shown, { onBlocked, onUnblocked });
    onClose();
  };

  const submitReport = async () => {
    if (!shown || !state.draft.reason || state.sending) return;
    const { reason } = state.draft;
    const details = state.draft.details.trim() || null;
    const problem = reportDetailsProblem(reason, details);
    if (problem) {
      update({ reportError: moderationErrorKey(problem) });
      return;
    }
    // The error box goes as the attempt starts, so a repeated failure is
    // announced again when it comes back.
    update({ sending: true, reportError: null });
    const target: ReportTarget = shown.reportTarget ?? {
      targetType: "user",
      targetId: shown.userId,
    };
    const result = await sendReport(target, reason, details ?? undefined);
    if ("error" in result) {
      update({ sending: false, reportError: moderationErrorKey(result.error) });
    } else {
      update({ sending: false, step: "sent" });
      onReported?.(target.targetId);
    }
  };

  const name = shown?.name ?? "";
  const reportsWhat = reportedThing(shown?.reportTarget);
  const title =
    state.step === "actions"
      ? name
      : state.step === "report"
        ? reportsWhat === "comment"
          ? t("moderation.report.commentTitle", { name })
          : reportsWhat === "game"
            ? t("sharedGames.detail.report.title", { name })
            : reportsWhat === "chunk"
              ? t("chunks.report.title", { name })
              : reportsWhat === "problem"
                ? t("problemAuthor.report.title", { name })
                : reportsWhat === "article"
                  ? t("articles.report.title", { name })
                  : reportsWhat === "editRequest"
                    ? t("chunks.editRequests.report.title", { name })
                    : t("moderation.report.title", { name })
        : t("moderation.report.sentTitle");

  const blockSpinner = state.blocking ? (
    <ActivityIndicator color={colors.primary} />
  ) : undefined;

  return (
    <BottomSheet
      visible={player !== null}
      onClose={onClose}
      title={title}
      footer={
        state.step === "report" ? (
          <Button
            title={t("moderation.report.submit")}
            onPress={() => void submitReport()}
            disabled={!state.draft.reason}
            loading={state.sending}
            fullWidth
            testID="report-submit"
          />
        ) : state.step === "sent" ? (
          <Button
            title={t("moderation.report.close")}
            onPress={onClose}
            variant="outline"
            fullWidth
            testID="report-close"
          />
        ) : undefined
      }
    >
      {state.step === "actions" && (
        <ListSection>
          <ListRow
            title={t("moderation.report.action")}
            subtitle={
              reportsWhat === "comment"
                ? t("moderation.report.commentDescription")
                : reportsWhat === "game"
                  ? t("sharedGames.detail.report.description")
                  : reportsWhat === "chunk"
                    ? t("chunks.report.description")
                    : reportsWhat === "problem"
                      ? t("problemAuthor.report.description")
                      : reportsWhat === "article"
                        ? t("articles.report.description")
                        : reportsWhat === "editRequest"
                          ? t("chunks.editRequests.report.description")
                          : undefined
            }
            leading={<ListIcon ionicon="flag" />}
            onPress={() => update({ step: "report" })}
            disabled={state.blocking}
            testID="player-actions-report"
          />
          <ListRow
            title={t("moderation.block.action")}
            subtitle={t("moderation.block.description")}
            leading={<ListIcon ionicon="ban" tint={feedbackColors.error} />}
            accessory="none"
            trailing={blockSpinner}
            onPress={() => void block()}
            disabled={state.blocking}
            testID="player-actions-block"
          />
        </ListSection>
      )}
      {state.step === "report" && (
        <ReportForm
          draft={state.draft}
          onChange={(draft) => update({ draft, reportError: null })}
          error={state.reportError}
        />
      )}
      {state.step === "sent" && (
        <View style={styles.sent}>
          <Text style={[styles.sentBody, { color: colors.foreground }]}>
            {t("moderation.report.sentBody")}
          </Text>
          <ListSection>
            <ListRow
              title={t("moderation.report.blockToo")}
              subtitle={t("moderation.block.description")}
              leading={<ListIcon ionicon="ban" tint={feedbackColors.error} />}
              accessory="none"
              trailing={blockSpinner}
              onPress={() => void block()}
              disabled={state.blocking}
              testID="report-sent-block"
            />
            <ListRow
              title={t("moderation.report.contact")}
              leading={<ListIcon ionicon="mail" />}
              accessory="external"
              onPress={() => openWebPage("/contact", i18n.language)}
              testID="report-sent-contact"
            />
          </ListSection>
        </View>
      )}
    </BottomSheet>
  );
}

/**
 * What the sheet says a report names. A comment under an announcement
 * (`topic_post`) and a comment on a published game (`game_comment`) are one
 * thing to the player, so both get the comment's title and line; they are
 * two target types only because the server keeps them in different tables.
 * A chunk's "⋯" names the chunk (its title and description are the
 * evidence), as a published game's names the game. An edit request's names
 * the request, whether it is for a chunk or for a problem.
 */
function reportedThing(
  target: ModeratedPlayer["reportTarget"],
):
  | "comment"
  | "game"
  | "chunk"
  | "problem"
  | "article"
  | "editRequest"
  | "user" {
  switch (target?.targetType) {
    case "topic_post":
    case "game_comment":
      return "comment";
    case "game":
      return "game";
    case "chunk":
      return "chunk";
    case "position":
      return "problem";
    case "article":
      return "article";
    case "chunk_edit_request":
    case "position_edit_request":
      return "editRequest";
    case undefined:
      return "user";
  }
}

const styles = StyleSheet.create({
  sent: {
    gap: spacing.lg,
  },
  sentBody: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
});
