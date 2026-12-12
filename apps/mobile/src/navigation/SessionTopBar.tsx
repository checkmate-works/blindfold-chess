import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { spacing } from "../theme";
import { SessionCloseButton } from "./SessionCloseButton";

type Props = {
  /** Shown at the trailing edge (a clock, a progress label). */
  children?: ReactNode;
  /** Ask before leaving; see `SessionCloseButton`. Defaults to true. */
  confirm?: boolean;
  /**
   * Drawn in place of the working × (`SessionCloseButton`). For a sample of
   * a session screen outside the session modal, such as the introduction's:
   * the working one closes the modal and takes over Android's back button.
   */
  close?: ReactNode;
};

/**
 * The top row of a header-less session screen: the × that leaves the
 * session modal, and whatever the screen shows opposite it. For the screens
 * that do not render inside `PracticeSessionScreen` (which has this row
 * built in).
 */
export function SessionTopBar({ children, confirm = true, close }: Props) {
  return (
    <View style={styles.row}>
      {close ?? <SessionCloseButton confirm={confirm} />}
      <View style={styles.trailing}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    minHeight: 44,
  },
  trailing: {
    flex: 1,
    alignItems: "flex-end",
  },
});
