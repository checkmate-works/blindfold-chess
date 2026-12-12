import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { CollectionGrid } from "../../components/CollectionGrid";
import { SectionTitle } from "../../components/SectionTitle";

/**
 * Spaced cards, without the extra frame and row dividers of a grouped list;
 * two abreast in a regular window (`CollectionGrid`).
 */
export function PracticeCardSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <SectionTitle>{title}</SectionTitle>
      <CollectionGrid gap={CARD_GAP}>{children}</CollectionGrid>
    </View>
  );
}
/** Between the heading and the cards, and between cards. */
const CARD_GAP = 12;

const styles = StyleSheet.create({
  section: { gap: CARD_GAP },
});
