import { useLayoutEffect } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useNavigation } from "expo-router";
import { useTranslation } from "react-i18next";

import { mayHaveUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import {
  AboveFloatingActionButton,
  Screen,
  useFloatingActionButtonClearance,
} from "../../../components";
import { PracticeArticlesSection } from "../../../features/learn/RequiredKnowledgeSection";
import { HelpHeaderButton } from "../../../features/help/ScreenHelp";
import { ModerationSnackbar } from "../../../features/moderation";
import { FeaturedPositionsSection } from "../../../features/position-memory/FeaturedPositionsSection";
import { usePositionMemoryHelp } from "../../../features/position-memory/use-position-memory-help";
import { CreateProblemButton } from "../../../features/position-compose/CreateProblemButton";
import {
  ProblemCatalog,
  useProblemCatalog,
} from "../../../features/problem-list/ProblemCatalog";
import { SharedGamesSignUpOffer } from "../../../features/shared-games/SharedGamesList";
import { usePullToRefresh } from "../../../lib/use-pull-to-refresh";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { spacing } from "../../../theme";

/**
 * Position memory (the web's `/practice/position-memory`), laid out as the
 * puzzle list is and under its rules (`../puzzle/index.tsx`): a signed-in
 * member with a username gets every problem members submitted, newest first,
 * with the web's orders and cards (`ProblemCatalog`); anyone else gets the
 * featured set the operators picked and the offer of an account that opens
 * the rest. Each row opens the problem's page, where the memorisation time
 * is set and the run starts. Under them are the articles the web's result
 * lists under "Required Knowledge".
 *
 * Over them floats the "+" that writes a problem or goes on with a draft
 * (`CreateProblemButton`), as over the puzzles and under the same terms: it
 * is drawn whatever became of the read and for a signed-out player too, and
 * the viewer's published problems are reached from My Page, not from here.
 * The composer is left back to here, so the screen shows its notice, above
 * the button, and that of a block made on a problem's page, which closes.
 *
 * The web's setup form is not ported. Its multi-problem session over the
 * built-in positions or the player's own FENs does not suit a phone, where a
 * problem is opened one at a time, so a run on mobile is always one problem
 * (see the session), and the problem source, count and shuffle have nothing
 * left to set.
 */
export default function PositionMemoryList() {
  const { t } = useTranslation();
  const auth = useAuth();
  // Until it is known who is signed in, the list's placeholder is drawn.
  const closed = auth.status !== "loading" && !mayHaveUsername(auth);
  const catalog = useProblemCatalog("memoryPosition", mayHaveUsername(auth));
  const pullToRefresh = usePullToRefresh(catalog.list.reload);
  const navigation = useNavigation();
  const help = usePositionMemoryHelp();
  const openHelp = help.open;
  const buttonClearance = useFloatingActionButtonClearance();

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => <HelpHeaderButton onPress={openHelp} />,
    });
  }, [navigation, openHelp]);

  return (
    <Screen edges={[]} wide={closed}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: buttonClearance + spacing.md },
        ]}
        // The featured set is read on focus only and has nothing to pull.
        refreshControl={
          closed ? undefined : <RefreshControl {...pullToRefresh} />
        }
      >
        {closed ? (
          <>
            <FeaturedPositionsSection />
            <SharedGamesSignUpOffer
              messages={{
                signUp: t("positionMemory.list.signUpMessage"),
                username: t("positionMemory.list.usernameMessage"),
              }}
            />
          </>
        ) : (
          <ProblemCatalog {...catalog} />
        )}
        <PracticeArticlesSection menuType="position_memory" placement="setup" />
      </ScrollView>
      <CreateProblemButton kind="memory" />
      <AboveFloatingActionButton>
        <ScreenNoticeSnackbar />
        <ModerationSnackbar />
      </AboveFloatingActionButton>
      {help.sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
});
