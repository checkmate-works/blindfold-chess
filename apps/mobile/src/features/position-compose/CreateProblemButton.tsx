import { useState } from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  BottomSheet,
  FloatingActionButton,
  ListIcon,
  ListRow,
  ListSection,
} from "../../components";
import { formatLocalDate } from "../../lib/format-local-date";
import { COMPOSE_KINDS } from "./compose-kinds";
import { createChoices, type CreateChoices } from "./create-choices";
import { useDraftList } from "./use-draft-list";

type Choices = Extract<CreateChoices, { kind: "choose" }>;

/**
 * The "+" of a list of problems: begins one of `kind`, or, for a member with
 * drafts, first asks in a sheet whether to go on with one (`createChoices`
 * has the rules).
 *
 * @description
 * The drafts are read when the screen gains the focus, not on the press, so
 * the press is answered at once. The sheet keeps what was known at that
 * moment: an answer that arrived while it is up would move its rows under
 * the finger.
 *
 * Anyone without a username goes straight to the composer, whose first step
 * offers them the sign-up.
 */
export function CreateProblemButton({ kind }: { kind: PositionDraftKind }) {
  // Keys here: puzzleCompose.entry.{create,createDescription,new},
  // puzzleCompose.drafts.untitled,
  // memoryCompose.entry.{create,createDescription,new},
  // memoryCompose.drafts.untitled
  const { words, routes } = COMPOSE_KINDS[kind];
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const isMember = mayHaveUsername(useAuth());
  const { list } = useDraftList(isMember);
  // Kept after closing, so the rows stay while the sheet slides away.
  const [choices, setChoices] = useState<Choices | null>(null);
  const [visible, setVisible] = useState(false);

  const compose = (draft?: string) =>
    router.push({
      pathname: `${routes.compose}/position`,
      params: draft === undefined ? {} : { draft },
    });

  const handlePress = () => {
    const next: CreateChoices = isMember
      ? createChoices(kind, list)
      : { kind: "compose" };
    if (next.kind === "compose") {
      compose();
      return;
    }
    setChoices(next);
    setVisible(true);
  };

  // The sheet closes first: a screen pushed while it is up would open
  // underneath it on iOS.
  const closeAnd = (go: () => void) => () => {
    setVisible(false);
    go();
  };

  return (
    <>
      <FloatingActionButton
        icon="add"
        onPress={handlePress}
        accessibilityLabel={t(`${words}.entry.create`)}
        testID={`${kind}-create`}
      />
      <BottomSheet
        visible={visible}
        onClose={() => setVisible(false)}
        title={t(`${words}.entry.create`)}
      >
        {choices && (
          <ListSection
            footer={
              choices.fullAt === null
                ? undefined
                : t("positionCompose.drafts.full", { limit: choices.fullAt })
            }
          >
            <ListRow
              title={t(`${words}.entry.new`)}
              subtitle={t(`${words}.entry.createDescription`)}
              leading={<ListIcon ionicon="add" />}
              onPress={closeAnd(() => compose())}
              disabled={choices.fullAt !== null}
              testID={`${kind}-create-new`}
            />
            {choices.latest && (
              <ListRow
                title={t("positionCompose.entry.continue")}
                subtitle={`${
                  choices.latest.title ?? t(`${words}.drafts.untitled`)
                } · ${formatLocalDate(choices.latest.updatedAt, i18n.language)}`}
                leading={<ListIcon ionicon="create-outline" />}
                onPress={closeAnd(() => compose(choices.latest?.id))}
                testID={`${kind}-create-continue`}
              />
            )}
            {choices.all !== null && (
              <ListRow
                title={t("positionCompose.entry.allDrafts")}
                value={
                  choices.all === "unknown" ? undefined : String(choices.all)
                }
                leading={<ListIcon ionicon="document-text-outline" />}
                onPress={closeAnd(() => router.push(routes.drafts))}
                testID={`${kind}-create-drafts`}
              />
            )}
          </ListSection>
        )}
      </BottomSheet>
    </>
  );
}
