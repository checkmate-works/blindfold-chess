import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListIcon, ListRow, ListSection } from "../../components";
import { useOnboardingStatus } from "../../hooks/useOnboardingStatus";

/**
 * The way back into the introduction (the slides at `/onboarding`),
 * which the home tab no longer lists. Replaying it shows the slides again
 * without touching the stored "onboarding done" flag; a development build
 * also gets a row that clears the flag, so the first-launch redirect and
 * the account offer after the first session can be checked again.
 */
export function TutorialSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const { clearStatus } = useOnboardingStatus();
  // The help page is a root-stack screen, so the slides are pushed over it;
  // the last slide's exit pops back to the tabs itself (`app/onboarding.tsx`).
  const openOnboarding = () => router.push("/onboarding");

  return (
    <ListSection title={t("about.tutorial.title")}>
      <ListRow
        leading={<ListIcon ionicon="chatbubbles-outline" />}
        title={t("about.tutorial.replay")}
        onPress={openOnboarding}
        testID="about-replay-onboarding"
      />
      {__DEV__ ? (
        <ListRow
          leading={<ListIcon ionicon="refresh-outline" />}
          title="Reset Onboarding (Debug)"
          onPress={async () => {
            await clearStatus();
            openOnboarding();
          }}
        />
      ) : null}
    </ListSection>
  );
}
