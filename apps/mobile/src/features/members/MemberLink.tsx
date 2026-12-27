import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";

import { useOpenRootScreen } from "../../navigation/use-open-root-screen";
import { useTheme } from "../../theme";

/**
 * Where a member's avatar and name open their profile
 * (`app/members/[username]/index.tsx`): on a ranking row, a featured
 * problem's author line, a notification about another member, a published
 * game's list row and page, and a comment (under an announcement or on a
 * published game).
 *
 * With a `username` the children become one button that pushes the profile
 * on the root stack (through `useOpenRootScreen`, as an author line is also
 * drawn inside the session modal); without one (the viewer's own line, an
 * anonymous row) they are drawn as they were, not pressable.
 *
 * A ranking row, an author line and a notification show only the member, so
 * they have no "⋯" for Report and Block: the profile is where those are, and
 * a report from there names the same target, the member. App Store Guideline
 * 1.2 asks for a way to report and to block, not for an entry on every row.
 * A comment and a game's page do have a "⋯", for reporting what was written;
 * it is a button of its own beside this one, so a screen reader reaches both.
 * Pressing changes only the fill, as every control's does.
 */
export function MemberLink({
  username,
  name,
  accessibilityLabel,
  style,
  testID,
  onOpen,
  children,
}: {
  /** The member to open; `null` draws the children unlinked. */
  readonly username: string | null;
  /** The member's name, for the hint a screen reader gives. */
  readonly name: string;
  /** The label of the whole line; the name when absent. */
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
  /**
   * Called just before the profile is pushed, for a line drawn in a sheet,
   * which has to close first.
   */
  readonly onOpen?: () => void;
  readonly children: ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const open = useOpenRootScreen();
  const label = accessibilityLabel ?? name;

  if (username === null) {
    return (
      <View style={style} accessible accessibilityLabel={label} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      onPress={() => {
        onOpen?.();
        open({ pathname: "/members/[username]", params: { username } });
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t("memberProfile.openProfile", { name })}
      testID={testID}
      style={({ pressed }) => [
        style,
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      {children}
    </Pressable>
  );
}
