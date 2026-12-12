import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";

import {
  ListRow,
  ListSection,
  SkeletonListSection,
  Snackbar,
  TabScrollView,
} from "../components";
import {
  isSupportAvailable,
  SUPPORT_AMOUNTS,
  supportAmountOf,
} from "../features/support/support-products";
import { useSupportPurchase } from "../features/support/use-support-purchase";
import { fontSize, spacing, useTheme } from "../theme";

/**
 * Support the app: a one-off in-app purchase at one of eight amounts, for a
 * player who wants to back an app that is free, with every feature and no
 * ads.
 *
 * @description
 * Pushed on the root stack from mypage's last row, on iOS only (see
 * `isSupportAvailable`). The text says support is voluntary and changes
 * nothing the player can use, then lists the products at the prices the App
 * Store returns for the player's storefront; a tap opens Apple's purchase
 * sheet. While one purchase is in progress its row shows a spinner and the
 * other rows cannot be pressed. The result is a snackbar: thanks, waiting
 * for approval, or failed — and nothing when the player closes the sheet.
 *
 * The screen names no other way to pay — no support page on the web, no
 * card or payment service — and links to none: App Store Review Guideline
 * 3.1.1(a) does not allow pointing players from the app to a purchase
 * outside it, outside the United States. It also says "support", never a
 * word for giving to charity, which the guidelines allow in an app only for
 * approved nonprofits.
 */
export default function SupportScreen() {
  if (!isSupportAvailable(Platform.OS)) return null;
  return <SupportContent />;
}

function SupportContent() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { status, products, purchasingId, outcome, purchase, clearOutcome } =
    useSupportPurchase();

  return (
    <View style={styles.root}>
      <TabScrollView contentContainerStyle={styles.content}>
        <View style={styles.intro}>
          <Text style={[styles.paragraph, { color: colors.mutedForeground }]}>
            {t("support.intro1")}
          </Text>
          <Text style={[styles.paragraph, { color: colors.mutedForeground }]}>
            {t("support.intro2")}
          </Text>
        </View>
        {status === "loading" && (
          <SkeletonListSection
            title={t("support.amounts")}
            rows={SUPPORT_AMOUNTS.length}
          />
        )}
        {status === "ready" && (
          <ListSection title={t("support.amounts")}>
            {products.map((product) => {
              const isPurchasing = purchasingId === product.id;
              return (
                <ListRow
                  key={product.id}
                  title={product.displayPrice}
                  onPress={() => purchase(product.id)}
                  disabled={purchasingId !== null && !isPurchasing}
                  accessory="none"
                  trailing={
                    isPurchasing ? (
                      <ActivityIndicator color={colors.primary} />
                    ) : undefined
                  }
                  testID={`support-product-${supportAmountOf(product.id)}`}
                />
              );
            })}
          </ListSection>
        )}
        {status === "unavailable" && (
          <Text
            style={[styles.paragraph, { color: colors.mutedForeground }]}
            testID="support-unavailable"
          >
            {t("support.unavailable")}
          </Text>
        )}
      </TabScrollView>
      {/* support.{thanks,pending,failed} */}
      {outcome && (
        <Snackbar
          key={outcome}
          message={t(`support.${outcome}`)}
          onDismiss={clearOutcome}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    gap: spacing.lg,
  },
  intro: {
    gap: spacing.sm,
  },
  paragraph: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
