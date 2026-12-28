import { useLayoutEffect } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useNavigation } from "expo-router";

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
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { spacing } from "../../../theme";

/**
 * Position memory, laid out as the puzzle list is: the featured problems,
 * each row opening the problem's page, where the memorisation time is set
 * and the run starts, then the articles the web's result lists under
 * "Required Knowledge".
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
    <Screen edges={[]} wide>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: buttonClearance + spacing.md },
        ]}
      >
        <FeaturedPositionsSection />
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
