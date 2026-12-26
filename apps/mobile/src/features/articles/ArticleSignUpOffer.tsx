import { StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import { fontWeight, spacing } from "../../theme";
import { AccountOfferCard } from "../account/AccountOfferCard";

/**
 * What stands in place of a member article for a reader who may not be
 * sent it: signing up (or in) when signed out, choosing a username when
 * signed in without one. Articles written by members are shown to members
 * only, who can report one and block its author; the words say that the
 * account is what opens it. The buttons are the account offer's own.
 */
export function ArticleSignUpOffer() {
  const { t } = useTranslation();
  return (
    <AccountOfferCard
      signUpMessage={t("articles.member.signUpMessage")}
      usernameMessage={t("articles.member.usernameMessage")}
      testIDPrefix="article"
      messageTestID="article-sign-up-offer"
      messageStyle={styles.message}
      actionsStyle={styles.actions}
    />
  );
}

const styles = StyleSheet.create({
  message: {
    fontWeight: fontWeight.normal,
  },
  actions: {
    gap: spacing.sm,
  },
});
