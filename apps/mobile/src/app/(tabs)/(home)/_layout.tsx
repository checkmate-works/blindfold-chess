import { useIsFocused, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { HOME_ACCOUNT_TARGET } from "../../../features/help/screen-tours";
import { useSpotlightTarget } from "../../../features/help/spotlight";
import { HeaderIconButton } from "../../../navigation/HeaderIconButton";
import { TabStack } from "../../../navigation/stack-options";

/**
 * The home tab's stack. Its header carries the person icon into mypage
 * (`app/mypage.tsx`, pushed on the root stack), the one entry to the
 * account, the user's records and settings, as in the mahjong app. Settings has no tab of its own and is
 * reached from mypage.
 */
export default function Layout() {
  return <TabStack titleKey="tabs.home" headerRight={() => <MypageButton />} />;
}

/**
 * The person icon. The home tour's mypage page points at it, so it is
 * registered as that page's spotlight target while home is in front.
 */
function MypageButton() {
  const { t } = useTranslation();
  const router = useRouter();
  const target = useSpotlightTarget(HOME_ACCOUNT_TARGET, {
    enabled: useIsFocused(),
    aboveStage: true,
  });
  return (
    <HeaderIconButton
      icon="person-circle-outline"
      accessibilityLabel={t("mypage.title")}
      onPress={() => router.push("/mypage")}
      testID="home-mypage"
      spotlightTarget={target}
    />
  );
}
