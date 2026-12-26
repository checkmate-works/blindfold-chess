import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { Button, Card } from "../../components";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";

type Props = {
  /** Said to a signed-out player: what signing up opens here. */
  readonly signUpMessage: string;
  /** Said to a member without a username: what choosing one opens here. */
  readonly usernameMessage: string;
  /** `<prefix>-username-cta`, `<prefix>-sign-up-cta`, `<prefix>-sign-in-cta`. */
  readonly testIDPrefix: string;
  readonly messageTestID?: string;
  readonly messageStyle?: StyleProp<TextStyle>;
  readonly actionsStyle?: StyleProp<ViewStyle>;
};

/**
 * What stands in place of members' content for a player who may not be shown
 * it: signing up (or in) when signed out, choosing a username when signed in
 * without one. A viewer without either could neither report nor block, so
 * the content waits for the account.
 */
export function AccountOfferCard({
  signUpMessage,
  usernameMessage,
  testIDPrefix,
  messageTestID,
  messageStyle,
  actionsStyle,
}: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const needsUsername = useAuth().status === "signedIn";

  return (
    <Card style={styles.offer}>
      <Text
        style={[styles.message, { color: colors.foreground }, messageStyle]}
        testID={messageTestID}
      >
        {needsUsername ? usernameMessage : signUpMessage}
      </Text>
      <View style={[styles.actions, actionsStyle]}>
        {needsUsername ? (
          <Button
            title={t("recordCta.usernameButton")}
            size="lg"
            fullWidth
            onPress={() => router.push("/setup-username")}
            testID={`${testIDPrefix}-username-cta`}
          />
        ) : (
          <>
            <Button
              title={t("recordCta.signUpButton")}
              size="lg"
              fullWidth
              onPress={() => router.push("/sign-up")}
              testID={`${testIDPrefix}-sign-up-cta`}
            />
            <Button
              title={t("recordCta.signIn")}
              variant="ghost"
              size="sm"
              onPress={() => router.push("/sign-in")}
              testID={`${testIDPrefix}-sign-in-cta`}
            />
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  offer: {
    gap: spacing.md,
  },
  message: {
    fontSize: fontSize.md,
    lineHeight: 22,
    fontWeight: fontWeight.semibold,
  },
  actions: {
    gap: spacing.xs,
    alignItems: "center",
  },
});
