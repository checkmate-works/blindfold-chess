import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  BottomBar,
  Screen,
  SkeletonBlock,
  SkeletonText,
} from "../../components";
import { ScreenMessage } from "../../components/ScreenMessage";
import { spacing, touchTarget } from "../../theme";
import { DetailsForm } from "./ComposeDetailsScreen";
import type { ComposeOpenResult } from "./compose-session";
import {
  composeErrorKey,
  openFailureCode,
  publishedProblemError,
} from "./compose-validation";
import { ComposeSignUpOffer } from "./ComposeSignUpOffer";
import { composeSessions, useComposeSession } from "./use-compose-session";
import { useLeaveSessionWhenRemoved } from "./use-leave-session";

/**
 * Edit Problem (公開済みの問題の編集): a published puzzle or position-memory
 * problem of the member's own, opened with its `id`.
 *
 * @description
 * **One screen, not the steps that write a problem.** Most edits touch only
 * the title or the description, and walking through the board and the
 * solution to reach them made a typo cost three screens. The fields are
 * therefore the first thing here, with Save under them. The position and the
 * solution are rows that open the screens a new problem is written on, each
 * by itself, and the preview comes last: above the fields, where a new
 * problem has it, the board would push them off a phone's screen. The web's
 * `/practice/puzzle/[id]/edit` is laid out the same way.
 *
 * **One Save for everything.** Those screens change the session and come back
 * here. A Save of their own could publish a new position whose solution
 * cannot be played any more.
 *
 * **This screen has the session:** it opens the problem and ends the session
 * when it is removed from the stack, which drops what was not saved (the form
 * asks first). `edit-session.ts` says why no copy is kept.
 */
export function EditProblemScreen({ kind }: { kind: PositionDraftKind }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const auth = useAuth();
  useLeaveSessionWhenRemoved(kind);

  return (
    <Screen edges={[]}>
      {auth.status === "loading" ? (
        <EditFormSkeleton />
      ) : !mayHaveUsername(auth) ? (
        <View style={styles.offer}>
          <ComposeSignUpOffer kind={kind} />
        </View>
      ) : (
        <OpenedProblem kind={kind} positionId={id} />
      )}
    </Screen>
  );
}

/** Opens the problem once, and draws the form when it is there. */
function OpenedProblem({
  kind,
  positionId,
}: {
  readonly kind: PositionDraftKind;
  readonly positionId: string;
}) {
  const { t } = useTranslation();
  const session = useComposeSession(kind);
  const own = session?.target?.positionId === positionId ? session : null;
  const [start, setStart] = useState<"starting" | ComposeOpenResult>(
    own === null ? "starting" : "ok",
  );
  // The session ends before the screen does, on saving. What it last held
  // stays drawn, so that the screen does not slide away blank.
  const [shown, setShown] = useState(own);
  if (own !== null && own !== shown) setShown(own);

  useEffect(() => {
    if (start !== "starting") return;
    void composeSessions[kind].openPublished(positionId).then(setStart);
  }, [kind, positionId, start]);

  if (shown !== null) return <DetailsForm state={shown} />;
  if (start === "starting" || start === "ok") return <EditFormSkeleton />;
  return (
    <ScreenMessage
      // The keys are listed at `composeErrorKey`.
      message={t(
        composeErrorKey(publishedProblemError(openFailureCode(start))),
      )}
      testID="compose-open-failed"
    />
  );
}

/** The form's shape while the account or the problem is being read. */
function EditFormSkeleton() {
  return (
    <>
      <ScrollView contentContainerStyle={styles.content} scrollEnabled={false}>
        <View style={styles.field}>
          <SkeletonText width="20%" lineHeight={20} />
          <SkeletonBlock height={touchTarget.actionSize} />
        </View>
        <View style={styles.field}>
          <SkeletonText width="20%" lineHeight={20} />
          <SkeletonBlock height={DESCRIPTION_HEIGHT} />
        </View>
        <SkeletonBlock height={ROWS_HEIGHT} />
        <SkeletonBlock height={ROWS_HEIGHT} />
      </ScrollView>
      <BottomBar>
        <SkeletonBlock height={52} />
      </BottomBar>
    </>
  );
}

/** The description field's least height in `DetailsForm`. */
const DESCRIPTION_HEIGHT = 132;

/** A `ListSection` of two rows, their separator and the panel's border. */
const ROWS_HEIGHT = 2 * 52 + 3;

const styles = StyleSheet.create({
  offer: {
    padding: spacing.md,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.lg,
  },
  field: {
    gap: spacing.sm,
  },
});
