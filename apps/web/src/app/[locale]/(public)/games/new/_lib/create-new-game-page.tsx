import { Suspense } from 'react';
import type { ReactNode } from 'react';

import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import type { InterpolatingTranslator } from '@/i18n/translator';

import { getOptionalUser } from '@/lib/auth';
import { getMaiaEngineAccess } from '@/lib/users/can-use-maia';
import type { MaiaEngineAccess } from '@/lib/users/can-use-maia';

import { PageLayout } from '@/app/[locale]/_components';
import { type HelpStep, HelpTourButton } from '@/app/[locale]/_components/HelpTourButton';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { Locale } from '@/app/[locale]/_lib/types';

import { GameLimitCheck } from '../_components/GameLimitCheck';

type Props = {
  params: Promise<{
    locale: Locale;
  }>;
};

type CreateNewGamePageConfig = {
  /** Root-namespace i18n key for the page + metadata title (e.g. `newGame.pgnPageTitle`). */
  titleKey: string;
  /** Canonical metadata path (e.g. `games/new/pgn`). */
  path: string;
  /**
   * The help-tour steps over this mode's own input, before the steps every
   * mode shares (see {@link engineAndSkillHelpSteps}). Built from the
   * `newGame`-namespace translator.
   */
  buildLeadingHelpSteps?: (tNewGame: InterpolatingTranslator) => HelpStep[];
  /** Render the engine-backed form for this mode. */
  renderForm: (args: { locale: Locale; maiaAccess: MaiaEngineAccess }) => ReactNode;
};

/**
 * The help-tour steps over the engine cards and the skill-level dropdown,
 * which every engine-backed form ends with. The tour walks the engine cards
 * first, then the dropdown — the order the form reads top-to-bottom.
 */
function engineAndSkillHelpSteps(tNewGame: InterpolatingTranslator): HelpStep[] {
  return [
    {
      targetId: 'engine-selector',
      title: tNewGame('selectEngine'),
      description: tNewGame('helpEngineDescription'),
      side: 'bottom',
      align: 'center',
    },
    {
      targetId: 'skill-level-selector',
      title: tNewGame('selectLevel'),
      description: tNewGame('helpSkillLevelDescription'),
      side: 'top',
      align: 'center',
    },
  ];
}

/**
 * Builds a `games/new/<mode>` page for the engine-backed modes (standard,
 * pgn, position). These pages are identical apart from their title, help-tour
 * steps, and the form component: each resolves the viewer's Maia entitlement,
 * then renders the form inside GameLimitCheck + Suspense.
 *
 * `generateStaticParams` is retained for metadata pre-render, but the page
 * reads cookies (auth state for the Maia entitlement check), so Next.js
 * switches to dynamic rendering at runtime — the desired behaviour, since the
 * form renders different UI per user.
 *
 * Note: the `dynamic` route-segment config is NOT returned from here. Next.js
 * statically parses route-segment config exports (`dynamic`, `revalidate`, …)
 * from their declaration site, and cannot read the value through a re-exported
 * factory return. Each page must declare `export const dynamic = 'force-dynamic'`
 * directly.
 *
 * The opening mode is intentionally NOT built here: it has no Maia check,
 * loads the openings catalog, and renders without Suspense.
 */
export function createNewGamePage(config: CreateNewGamePageConfig) {
  const generateStaticParams = generateLocaleStaticParams;

  async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { locale } = await params;
    setRequestLocale(locale);
    const t = await getTranslations({ locale });

    const title = t(config.titleKey);

    return {
      ...generateCanonicalMetadata({ locale, path: config.path, title }),
      title: resolveTitle(title, locale),
    };
  }

  async function Page({ params }: Props) {
    const { locale } = await params;
    setRequestLocale(locale);
    const t = await getTranslations({ locale });
    const tNewGame = await getTranslations({ locale, namespace: 'newGame' });
    const tGames = await getTranslations({ locale, namespace: 'gamesPage' });

    const user = await getOptionalUser();
    const maiaAccess = await getMaiaEngineAccess(user?.id ?? null);

    const helpSteps = [
      ...(config.buildLeadingHelpSteps?.(tNewGame) ?? []),
      ...engineAndSkillHelpSteps(tNewGame),
    ];

    return (
      <PageLayout
        title={t(config.titleKey)}
        titleAction={<HelpTourButton steps={helpSteps} label={tNewGame('helpLabel')} />}
        locale={locale}
        breadcrumb={[
          { label: tGames('pageTitle'), href: '/games' },
          { label: t('newGame.title'), href: '/games/new' },
          { label: t(config.titleKey) },
        ]}
      >
        <GameLimitCheck locale={locale}>
          <Suspense fallback={null}>{config.renderForm({ locale, maiaAccess })}</Suspense>
        </GameLimitCheck>
      </PageLayout>
    );
  }

  return { generateStaticParams, generateMetadata, Page };
}
