import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type {
  PositionDraftKind,
  PositionDraftSummary,
} from "@blindfold-chess/features/position-draft";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { ListIcon, ListRow, ListSection, Screen } from "../../components";
import { ProblemListSkeleton } from "../problem-list/ProblemListSections";
import { COMPOSE_KINDS, otherKind } from "./compose-kinds";
import { ComposeSignUpOffer } from "./ComposeSignUpOffer";
import { DraftActionsSheet, DraftRow } from "./DraftRow";
import { deleteDraft } from "./drafts-api";
import { useDraftList, type DraftList } from "./use-draft-list";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";
import { postScreenNotice } from "../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../navigation/ScreenNoticeSnackbar";
import { spacing } from "../../theme";

/**
 * Drafts (問題の下書き): the problems of one kind the member has begun and not
 * published, most recently changed first, under the way to begin another. A
 * row goes on with its draft from the position step. The whole content of the
 * two `drafts` routes.
 *
 * @flow Opened from the sheet of the "+" over the kind's list and, for the
 * member's own, from their published problems (`mine`); also where the
 * composer is left to when it was opened from here, hence the snackbar.
 *
 * @description
 * Each kind has a list of its own, as each has its own published problems:
 * what leads here ("+", `mine`) is about one kind, and so is what the first
 * row creates. The server's limit on drafts, though, counts both kinds
 * together. So the first row is closed by the total, the footer gives the
 * total against the limit, and a row says how many drafts are of the other
 * kind and leads to them: without that, a member could be refused a new
 * problem with nothing in sight to delete.
 *
 * Drafts belong to an account with a username (the server refuses anyone
 * else), so anybody else sees the offer of what is missing and nothing is
 * asked for.
 *
 * A failed refresh keeps the rows already shown.
 */
export function DraftsScreen({ kind }: { kind: PositionDraftKind }) {
  // Keys here: puzzleCompose.entry.{create,createDescription},
  // memoryCompose.entry.{create,createDescription}
  const { words, routes } = COMPOSE_KINDS[kind];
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
      pathname: `${routes.compose}/position`,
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
          <ComposeSignUpOffer kind={kind} />
        ) : (
          <>
            <ListSection
              footer={
                isFull
                  ? t("positionCompose.drafts.full", { limit: loaded.limit })
                  : undefined
              }
            >
              <ListRow
                title={t(`${words}.entry.create`)}
                subtitle={t(`${words}.entry.createDescription`)}
                leading={<ListIcon ionicon="create-outline" />}
                onPress={() => router.push(`${routes.compose}/position`)}
                disabled={isFull}
                testID={`${kind}-drafts-create`}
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
                  testID={`${kind}-drafts-failed`}
                />
              </ListSection>
            ) : (
              <DraftsPanel
                kind={kind}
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
          remove(draft);
          postScreenNotice({ kind: "positionDraftDeleted" });
          return null;
        }}
      />
      <ScreenNoticeSnackbar />
    </Screen>
  );
}

function DraftsPanel({
  kind,
  list: { drafts, limit },
  onOpen,
  onActions,
}: {
  kind: PositionDraftKind;
  list: DraftList;
  onOpen: (draft: PositionDraftSummary) => void;
  onActions: (draft: PositionDraftSummary) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const ofKind = drafts.filter((draft) => draft.kind === kind);
  const others = drafts.length - ofKind.length;
  const other = COMPOSE_KINDS[otherKind(kind)];

  return (
    <>
      <ListSection
        footer={t("positionCompose.drafts.total", {
          total: drafts.length,
          limit,
        })}
        collection={ofKind.length > 0}
      >
        {ofKind.length === 0 ? (
          <ListRow title={t("positionCompose.drafts.empty")} />
        ) : (
          ofKind.map((draft) => (
            <DraftRow
              key={draft.id}
              draft={draft}
              onOpen={() => onOpen(draft)}
              onActions={() => onActions(draft)}
            />
          ))
        )}
      </ListSection>
      {others > 0 && (
        <ListSection>
          <ListRow
            // puzzleCompose.drafts.title, memoryCompose.drafts.title
            title={t(`${other.words}.drafts.title`)}
            value={String(others)}
            leading={<ListIcon ionicon="document-text-outline" />}
            onPress={() => router.push(other.routes.drafts)}
            testID={`${kind}-drafts-others`}
          />
        </ListSection>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
});
