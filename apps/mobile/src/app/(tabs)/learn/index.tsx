import { useTranslation } from "react-i18next";

import { TabScrollView } from "../../../components";
import { GUIDE_RANKS } from "../../../features/guides/content";
import { LearnToc } from "../../../features/learn/LearnToc";
import { LEARN_ARTICLES } from "../../../features/learn/generated/articles";
import { learnToc } from "../../../features/learn/learn-toc";
import { OnboardingWelcome } from "../../../features/onboarding/components/OnboardingWelcome";
import { useOnboardingWelcome } from "../../../features/onboarding/hooks/useOnboardingWelcome";

/**
 * The learn tab: a table of contents by rank, in ladder order, then the
 * columns. Guides and articles ship with the app (see
 * `scripts/bundle-guides.ts` and `scripts/bundle-learn-content.ts`), so the
 * tab works offline.
 *
 * @description
 * A rank's section opens with its guide (教本), the reading that is the
 * learn stage of every rank and where a rank's "Learn" cell sends the
 * player, then the articles its requirements' practices build on. Each
 * article is placed once only, under the first rank (in ladder order) that
 * asks for it, so the contents split the articles and a player can tell
 * how much is left to read; a rank's own screen lists every article it
 * needs, repeats included. The articles no rank asks for are the columns,
 * in the last section. A rank with neither a guide nor an article (1dan
 * today) has no section, since a heading with nothing under it leads
 * nowhere. The layout is `LearnToc`'s.
 *
 * The glossary list (`learn/glossary`) is built but has no entry here: it
 * is held back from the first release, so nothing links to it. A guide's
 * term links still open a single term's sheet.
 *
 * A player who answered "read the guide" in the onboarding chat lands here
 * with the mentor's word above the contents (`OnboardingWelcome`), which
 * says the guides are listed by rank and to start from the top one.
 */
export default function LearnTab() {
  const { t } = useTranslation();
  const welcome = useOnboardingWelcome();
  return (
    <TabScrollView>
      {welcome.shown && (
        <OnboardingWelcome
          title={t("onboarding.learnWelcomeTitle")}
          body={t("onboarding.learnWelcomeBody")}
          onDismiss={welcome.dismiss}
        />
      )}
      <LearnToc toc={learnToc(GUIDE_RANKS, LEARN_ARTICLES)} />
    </TabScrollView>
  );
}
