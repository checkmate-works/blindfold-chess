import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import type {
  MobileProblemRevision,
  MobileProblemRevisionChange,
} from "@blindfold-chess/features/mobile-api";
import type { PuzzleSolutionMove } from "@blindfold-chess/features/puzzle";

import { Card, Screen, StaticBoard } from "../../components";
import { ScreenMessage } from "../../components/ScreenMessage";
import { useFenSquares } from "../../components/use-fen-squares";
import { useContentWidth } from "../../layout";
import { formatLocalDate } from "../../lib/format-local-date";
import { useFetchedRecord } from "../../lib/use-fetched-record";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import type { OwnProblemKind } from "../own-problems/own-problems-api";
import { formatSolutionLine } from "./format-solution-line";
import { fetchProblemHistory } from "./problem-history-api";

/**
 * Problem Edit History (問題の編集履歴): the recorded edits of a puzzle or a
 * position-memory problem, newest first, each with what it changed before and
 * after. Pushed on the root stack from the problem's page.
 *
 * Whoever can see the problem can open it, signed out included (a featured
 * problem), and not only its author: a player who solved the problem earlier
 * must be able to see that it has changed since, and how.
 *
 * What arrives differs by viewer. The position and the moves always do: they
 * were validated as chess when written and hold no text. An earlier title,
 * description or note is text a member wrote, so another member is sent it
 * only once the server's text check has passed that edit's text, under the
 * conditions of the problem page's own text (an author the app can name, no
 * block either way, no open report by the viewer); the author is always sent
 * all of it. Where the text is held back, the panel says that the field
 * changed and that the earlier text is not shown. Text is drawn plain: no
 * Markdown, no link detection.
 *
 * No editor is named. Only a problem's author can edit its content, and the
 * author line of the page one step back already names them, or does not,
 * under the rules for showing a member; a name here would need those rules a
 * second time.
 *
 * There is no "⋯" for Report and Block either. What a report would name is
 * the problem, since no report target is a single edit, and the author line
 * one step back has that menu. The history is reached only from there, and a
 * report or a block takes the problem and its history away together.
 *
 * A changed position is two boards side by side with each FEN under them. The
 * boards are what a player reads; the FENs are there because a change of only
 * the side to move or the castling rights does not show on a board. The
 * boards have no cover, unlike the problem page's: opening the history is
 * asking to see what changed, and who wants to solve first does not open it.
 *
 * Before and after are told apart by their headings, with the earlier value
 * in the muted text colour. The web's red, green and strikethrough are that
 * page's look; the app takes its colours from the theme and has none that
 * means "removed" or "added", so none is added for this.
 */
export function ProblemHistoryScreen({ kind }: { kind: OwnProblemKind }) {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, loaded } = useFetchedRecord(`${kind}|${id}`, () =>
    fetchProblemHistory({ kind, id: id ?? "" }),
  );

  let body;
  if (loaded === null) {
    body = (
      <ScreenMessage
        message={state === null ? null : t("problemHistory.loadFailed")}
        testID="problem-history-failed"
      />
    );
  } else if (loaded.revisions.length === 0) {
    body = (
      <ScreenMessage
        message={t("problemHistory.empty")}
        testID="problem-history-empty"
      />
    );
  } else {
    body = (
      <ScrollView contentContainerStyle={styles.content}>
        {loaded.revisions.map((revision) => (
          <RevisionPanel key={revision.id} revision={revision} />
        ))}
      </ScrollView>
    );
  }
  return <Screen edges={["bottom"]}>{body}</Screen>;
}

/** One edit: its date, then each field it changed. */
function RevisionPanel({ revision }: { revision: MobileProblemRevision }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  return (
    <Card style={styles.panel}>
      <Text
        accessibilityRole="header"
        style={[styles.date, { color: colors.foreground }]}
      >
        {formatLocalDate(revision.createdAt, i18n.language)}
      </Text>
      {revision.changes.length === 0 ? (
        <Note>{t("problemHistory.unknownChange")}</Note>
      ) : (
        revision.changes.map((change) => (
          <View key={change.field} style={styles.change}>
            <Text style={[styles.field, { color: colors.foreground }]}>
              {/* problemHistory.fields.title
                  problemHistory.fields.description
                  problemHistory.fields.fen
                  problemHistory.fields.solution */}
              {t(`problemHistory.fields.${change.field}`)}
            </Text>
            <ChangeValues change={change} />
          </View>
        ))
      )}
    </Card>
  );
}

function ChangeValues({ change }: { change: MobileProblemRevisionChange }) {
  const { t } = useTranslation();
  if (change.field === "fen") {
    return <PositionChange from={change.from} to={change.to} />;
  }
  if (change.field === "solution") {
    return (
      <>
        <Side side="before">
          <SolutionLines solution={change.from} side="before" />
        </Side>
        <Side side="after">
          <SolutionLines solution={change.to} side="after" />
        </Side>
        {change.notesWithheld ? (
          <Note>{t("problemHistory.notesWithheld")}</Note>
        ) : null}
      </>
    );
  }
  if ("withheld" in change) {
    return <Note>{t("problemHistory.textWithheld")}</Note>;
  }
  return (
    <>
      <Side side="before">
        <Value side="before">
          {change.from || t("problemHistory.emptyValue")}
        </Value>
      </Side>
      <Side side="after">
        <Value side="after">
          {change.to || t("problemHistory.emptyValue")}
        </Value>
      </Side>
    </>
  );
}

type SideName = "before" | "after";

/** The value on one side of a change, under its heading. */
function Side({ side, children }: { side: SideName; children: ReactNode }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.side}>
      <Text style={[styles.sideLabel, { color: colors.mutedForeground }]}>
        {/* problemHistory.before
            problemHistory.after */}
        {t(`problemHistory.${side}`)}
      </Text>
      {children}
    </View>
  );
}

function Value({ side, children }: { side: SideName; children: string }) {
  const { colors } = useTheme();
  return (
    <Text
      style={[
        styles.value,
        {
          color: side === "before" ? colors.mutedForeground : colors.foreground,
        },
      ]}
    >
      {children}
    </Text>
  );
}

/** A line of the app's own words in place of, or under, a value. */
function Note({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text style={[styles.note, { color: colors.mutedForeground }]}>
      {children}
    </Text>
  );
}

/** A puzzle's answer lines, numbered only when there are several. */
function SolutionLines({
  solution,
  side,
}: {
  solution: PuzzleSolutionMove[][];
  side: SideName;
}) {
  const { t } = useTranslation();
  const lines = solution.map(formatSolutionLine).filter((line) => line !== "");
  if (lines.length === 0) {
    return <Value side={side}>{t("problemHistory.emptyValue")}</Value>;
  }
  return lines.map((line, index) => (
    <Value key={index} side={side}>
      {lines.length > 1 ? `${index + 1}. ${line}` : line}
    </Value>
  ));
}

const BOARD_GAP = spacing.md;

/** The page's and the panel's padding, and the panel's border, on both sides. */
const PANEL_INSET = 2 * (spacing.md + spacing.md + 1);

function PositionChange({ from, to }: { from: string; to: string }) {
  // Worked out from the column, not measured, so that both boards have their
  // size on the first frame.
  const size = (useContentWidth() - PANEL_INSET - BOARD_GAP) / 2;
  return (
    <View style={styles.boards}>
      <PositionSide side="before" fen={from} size={size} />
      <PositionSide side="after" fen={to} size={size} />
    </View>
  );
}

function PositionSide({
  side,
  fen,
  size,
}: {
  side: SideName;
  fen: string;
  size: number;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const renderSquare = useFenSquares(fen);
  return (
    <View style={{ width: size }}>
      <Side side={side}>
        <View
          accessible
          accessibilityRole="image"
          // problemHistory.before
          // problemHistory.after
          accessibilityLabel={`${t(`problemHistory.${side}`)}: ${fen}`}
        >
          <StaticBoard
            maxSize={size}
            horizontalInset={0}
            showCoordinates={false}
            renderSquare={renderSquare}
          />
        </View>
        <Text
          selectable
          style={[styles.fen, { color: colors.mutedForeground }]}
        >
          {fen}
        </Text>
      </Side>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  panel: {
    gap: spacing.md,
  },
  date: {
    fontSize: fontSize.md,
    lineHeight: 22,
    fontWeight: fontWeight.semibold,
  },
  change: {
    gap: spacing.sm,
  },
  field: {
    fontSize: fontSize.sm,
    lineHeight: 20,
    fontWeight: fontWeight.semibold,
  },
  side: {
    gap: spacing.xs,
  },
  sideLabel: {
    fontSize: fontSize.xs,
    lineHeight: 16,
    fontWeight: fontWeight.medium,
  },
  value: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  boards: {
    flexDirection: "row",
    gap: BOARD_GAP,
  },
  fen: {
    fontSize: fontSize.xs,
    lineHeight: 16,
  },
});
