import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { GuestPromotionQualification } from "@blindfold-chess/features/dojo-journey";

import { Button } from "../../../components/Button";
import { Card } from "../../../components/Card";
import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";
import { BeltBadge } from "../../dojo/BeltBadge";

type Props = {
  /** The rank whose game requirement the finished game satisfies. */
  rank: GuestPromotionQualification;
  /** Opens sign-up. */
  onSignUp: () => void;
};

/**
 * What a signed-out player's win would have earned, on the finish sheet:
 * the rank's belt, that the game met its requirement, that a win like it
 * played signed in promotes them, and the way to an account. The web's
 * finish dialog says the same over a guest's qualifying game; 1dan is named
 * as the black belt, as there.
 *
 * The web's line about the black belt's ad-free perk is left out: the app
 * shows no ads, so the perk would promise nothing here.
 *
 * The button is an outline one: the sheet's main action is "Play again" in
 * its footer, and a second primary button would compete with it.
 */
export function GuestPromotionPitch({ rank, onSignUp }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Card style={styles.card}>
      <View style={styles.heading}>
        <BeltBadge slug={rank} />
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.foreground }]}
        >
          {/* aiGame.result.guestPromotion.title.<rank>:
              aiGame.result.guestPromotion.title.1kyu,
              aiGame.result.guestPromotion.title.1dan */}
          {t(`aiGame.result.guestPromotion.title.${rank}`)}
        </Text>
      </View>
      <Text style={[styles.body, { color: colors.mutedForeground }]}>
        {/* aiGame.result.guestPromotion.body.<rank>:
            aiGame.result.guestPromotion.body.1kyu,
            aiGame.result.guestPromotion.body.1dan */}
        {t(`aiGame.result.guestPromotion.body.${rank}`)}
      </Text>
      <Button
        title={t("recordCta.signUpButton")}
        variant="outline"
        icon="person-add-outline"
        fullWidth
        onPress={onSignUp}
        testID="guest-promotion-sign-up"
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  title: {
    flex: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  body: {
    fontSize: fontSize.sm,
  },
});
