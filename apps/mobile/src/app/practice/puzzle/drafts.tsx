import { useCallback, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  clearPendingPositionDraft,
  type PositionDraftSummary,
} from "@blindfold-chess/features/position-draft";

import { mayHaveUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import { ListIcon, ListRow, ListSection, Screen } from "../../../components";
import { ProblemListSkeleton } from "../../../features/problem-list/ProblemListSections";
import { ComposeSignUpOffer } from "../../../features/puzzle-compose/ComposeSignUpOffer";
import {
  DraftActionsSheet,
  DraftRow,
} from "../../../features/puzzle-compose/DraftRow";
import {
  deleteDraft,
  fetchDrafts,
} from "../../../features/puzzle-compose/drafts-api";
import { onDraftsChanged } from "../../../features/puzzle-compose/use-compose-session";
import { asyncStorageAdapter } from "../../../lib/persistent-settings/async-storage-adapter";
import { usePullToRefresh } from "../../../lib/use-pull-to-refresh";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { spacing } from "../../../theme";

/**
 * Puzzle Drafts (パズルの下書き): the puzzles the member has begun and not
 * published, most recently changed first, under the way to begin another. A
 * row goes on with its draft from the position step.
 *
 * @flow Opened from the puzzle list (`./index`) and from the member's
 * published puzzles (`./mine`); also where the composer is left to when it
 * was opened from here, hence the snackbar.
 *
 * @description
 * Only puzzles are listed, as the app cannot write a position-memory
 * problem. The server's limit on drafts, though, counts both kinds
 * together. So "Create a puzzle" is closed by the total, and the footer
 * gives the total against the limit and says how many of them are
 * position-memory drafts, which open on the web: without that, a member
 * could be refused a new puzzle with no draft in sight to explain it.
 *
 * Drafts belong to an account with a username (the server refuses anyone
 * else), so anybody else sees the offer of what is missing and nothing is
 * asked for.
 *
 * A failed refresh keeps the rows already shown.
 */
export default function PuzzleDrafts() {
  const { t } = useTranslation();
  const router = useRouter();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const { list, reload, remove } = useDraftList(isMember);
  const pullToRefresh = usePullToRefresh(reload);
  const [actionsFor, setActionsFor] = useState<PositionDraftSummary | null>(
    null,
  );

  const open = (draft: PositionDraftSummary) =>
    router.push({
      pathname: "/practice/puzzle/compose/position",
      params: { draft: draft.id },
    });

  const closed = auth.status !== "loading" && !isMember;
  const loaded = list === null || list === "failed" ? null : list;
  const isFull = loaded !== null && loaded.drafts.length >= loaded.limit;

  return (
    <Screen edges={[]} wide>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          closed ? undefined : <RefreshControl {...pullToRefresh} />
        }
      >
        {closed ? (
          <ComposeSignUpOffer />
        ) : (
          <>
            <ListSection
              footer={
                isFull
                  ? t("puzzleCompose.drafts.full", { limit: loaded.limit })
                  : undefined
              }
            >
              <ListRow
                title={t("puzzleCompose.entry.create")}
                subtitle={t("puzzleCompose.entry.createDescription")}
                leading={<ListIcon ionicon="create-outline" />}
                onPress={() => router.push("/practice/puzzle/compose/position")}
                disabled={isFull}
                testID="puzzle-drafts-create"
              />
            </ListSection>
            {list === null ? (
              <ProblemListSkeleton subtitle />
            ) : list === "failed" ? (
              <ListSection>
                <ListRow
                  title={t("problemList.loadFailed")}
                  subtitle={t("problemList.tapToRetry")}
                  accessory="none"
                  onPress={() => void reload()}
                  testID="puzzle-drafts-failed"
                />
              </ListSection>
            ) : (
              <DraftsPanel
                list={list}
                onOpen={open}
                onActions={setActionsFor}
              />
            )}
          </>
        )}
      </ScrollView>
      <DraftActionsSheet
        draft={actionsFor}
        onClose={() => setActionsFor(null)}
        onOpen={(draft) => {
          // The sheet closes first: a screen pushed while it is up would
          // open underneath it on iOS.
          setActionsFor(null);
          open(draft);
        }}
        onDelete={async (draft) => {
          const error = await deleteDraft(draft.id);
          if (error !== null) return error;
          // Unless the sheet was closed and opened for another draft since.
          setActionsFor((shown) => (shown?.id === draft.id ? null : shown));
          remove(draft.id);
          postScreenNotice({ kind: "puzzleDraftDeleted" });
          return null;
        }}
      />
      <ScreenNoticeSnackbar />
    </Screen>
  );
}

type DraftList = {
  readonly drafts: readonly PositionDraftSummary[];
  /** How many drafts of either kind one member may keep. */
  readonly limit: number;
};

/**
 * The member's drafts of both kinds, read on every focus and, while the
 * screen has it, whenever a draft changes: leaving the composer saves in the
 * background, so its last save can land after this list was read. The
 * changes are not followed from under another screen, where each automatic
 * save would read a list nobody sees; the next focus reads it.
 *
 * Only the latest read's answer is used, so one begun before a deletion
 * cannot bring the row back.
 */
function useDraftList(enabled: boolean) {
  const [list, setList] = useState<DraftList | "failed" | null>(null);
  const reads = useRef(0);

  const reload = useCallback(async () => {
    const read = ++reads.current;
    const answer = await fetchDrafts();
    if (read !== reads.current) return;
    setList((shown) => {
      if (!("error" in answer)) return answer;
      return shown === null ? "failed" : shown;
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      void reload();
      return onDraftsChanged(() => void reload());
    }, [enabled, reload]),
  );

  /** Takes a deleted draft off the list, and its unsent copy off the device. */
  const remove = useCallback(
    (id: string) => {
      setList((shown) =>
        shown === null || shown === "failed"
          ? shown
          : { ...shown, drafts: shown.drafts.filter((d) => d.id !== id) },
      );
      // A copy that cannot be cleared is never opened again: its draft is gone.
      void clearPendingPositionDraft(asyncStorageAdapter, "puzzle", id).catch(
        () => undefined,
      );
      void reload();
    },
    [reload],
  );

  return { list, reload, remove };
}

function DraftsPanel({
  list: { drafts, limit },
  onOpen,
  onActions,
}: {
  list: DraftList;
  onOpen: (draft: PositionDraftSummary) => void;
  onActions: (draft: PositionDraftSummary) => void;
}) {
  const { t } = useTranslation();
  const puzzles = drafts.filter((draft) => draft.kind === "puzzle");
  const others = drafts.length - puzzles.length;
  const footer = [
    t("puzzleCompose.drafts.total", { total: drafts.length, limit }),
    ...(others > 0
      ? [t("puzzleCompose.drafts.memoryOnWeb", { number: others })]
      : []),
  ].join("\n");

  return (
    <ListSection footer={footer} collection={puzzles.length > 0}>
      {puzzles.length === 0 ? (
        <ListRow title={t("puzzleCompose.drafts.empty")} />
      ) : (
        puzzles.map((draft) => (
          <DraftRow
            key={draft.id}
            draft={draft}
            onOpen={() => onOpen(draft)}
            onActions={() => onActions(draft)}
          />
        ))
      )}
    </ListSection>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
});
