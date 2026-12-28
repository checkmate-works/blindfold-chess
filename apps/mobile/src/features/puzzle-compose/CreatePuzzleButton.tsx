import { useState } from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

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
import {
  createPuzzleChoices,
  type CreatePuzzleChoices,
} from "./create-puzzle-choices";
import { useDraftList } from "./use-draft-list";

type Choices = Extract<CreatePuzzleChoices, { kind: "choose" }>;

/**
 * The puzzle list's "+": begins a puzzle, or, for a member with drafts,
 * first asks in a sheet whether to go on with one (`createPuzzleChoices` has
 * the rules).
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
export function CreatePuzzleButton() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const isMember = mayHaveUsername(useAuth());
  const { list } = useDraftList(isMember);
  // Kept after closing, so the rows stay while the sheet slides away.
  const [choices, setChoices] = useState<Choices | null>(null);
  const [visible, setVisible] = useState(false);

  const compose = (draft?: string) =>
    router.push({
      pathname: "/practice/puzzle/compose/position",
      params: draft === undefined ? {} : { draft },
    });

  const handlePress = () => {
    const next: CreatePuzzleChoices = isMember
      ? createPuzzleChoices(list)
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
        accessibilityLabel={t("puzzleCompose.entry.create")}
        testID="puzzle-create"
      />
      <BottomSheet
        visible={visible}
        onClose={() => setVisible(false)}
        title={t("puzzleCompose.entry.create")}
      >
        {choices && (
          <ListSection
            footer={
              choices.fullAt === null
                ? undefined
                : t("puzzleCompose.drafts.full", { limit: choices.fullAt })
            }
          >
            <ListRow
              title={t("puzzleCompose.entry.new")}
              subtitle={t("puzzleCompose.entry.createDescription")}
              leading={<ListIcon ionicon="add" />}
              onPress={closeAnd(() => compose())}
              disabled={choices.fullAt !== null}
              testID="puzzle-create-new"
            />
            {choices.latest && (
              <ListRow
                title={t("puzzleCompose.entry.continue")}
                subtitle={`${
                  choices.latest.title ?? t("puzzleCompose.drafts.untitled")
                } · ${formatLocalDate(choices.latest.updatedAt, i18n.language)}`}
                leading={<ListIcon ionicon="create-outline" />}
                onPress={closeAnd(() => compose(choices.latest?.id))}
                testID="puzzle-create-continue"
              />
            )}
            {choices.all !== null && (
              <ListRow
                title={t("puzzleCompose.entry.allDrafts")}
                value={
                  choices.all === "unknown" ? undefined : String(choices.all)
                }
                leading={<ListIcon ionicon="document-text-outline" />}
                onPress={closeAnd(() => router.push("/practice/puzzle/drafts"))}
                testID="puzzle-create-drafts"
              />
            )}
          </ListSection>
        )}
      </BottomSheet>
    </>
  );
}
