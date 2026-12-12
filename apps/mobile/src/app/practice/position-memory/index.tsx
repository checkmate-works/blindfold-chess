import { useLayoutEffect } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useNavigation } from "expo-router";

import { Screen } from "../../../components";
import { PracticeArticlesSection } from "../../../features/learn/RequiredKnowledgeSection";
import { HelpHeaderButton } from "../../../features/help/ScreenHelp";
import { FeaturedPositionsSection } from "../../../features/position-memory/FeaturedPositionsSection";
import { usePositionMemoryHelp } from "../../../features/position-memory/use-position-memory-help";
import { spacing } from "../../../theme";

/**
 * Position memory, laid out as the puzzle list is: the featured problems,
 * each row opening the problem's page, where the memorisation time is set
 * and the run starts, then the articles the web's result lists under
 * "Required Knowledge".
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

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => <HelpHeaderButton onPress={openHelp} />,
    });
  }, [navigation, openHelp]);

  return (
    <Screen edges={[]} wide>
      <ScrollView contentContainerStyle={styles.content}>
        <FeaturedPositionsSection />
        <PracticeArticlesSection menuType="position_memory" placement="setup" />
      </ScrollView>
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
