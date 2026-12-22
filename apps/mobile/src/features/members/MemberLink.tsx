import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";

import { useOpenRootScreen } from "../../navigation/use-open-root-screen";
import { useTheme } from "../../theme";

/**
 * Where a member's avatar and name open their profile
 * (`app/members/[username]/index.tsx`): on a leaderboard row, a featured
 * problem's author line, a comment under an announcement and a
 * notification about another member (whose row has no "⋯": the profile
 * is where its Report and Block are).
 *
 * With a `username` the children become one button that pushes the profile
 * on the root stack (through `useOpenRootScreen`, as an author line is also
 * drawn inside the session modal); without one (the viewer's own line, an
 * anonymous row) they are drawn as they were, not pressable. The "⋯" for
 * Report and Block stays a button of its own beside it, so a screen reader
 * reaches both. Pressing changes only the fill, as every control's does.
 */
export function MemberLink({
  username,
  name,
  accessibilityLabel,
  style,
  testID,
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
      onPress={() =>
        open({ pathname: "/members/[username]", params: { username } })
      }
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
