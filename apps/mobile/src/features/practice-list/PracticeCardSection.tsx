import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { SectionTitle } from "../../components/SectionTitle";

/** Spaced cards, without the extra frame and row dividers of a grouped list. */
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
      {children}
    </View>
  );
}
const styles = StyleSheet.create({
  section: { gap: 12 },
});
