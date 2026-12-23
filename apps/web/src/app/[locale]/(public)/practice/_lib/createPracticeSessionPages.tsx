import type { ReactNode } from 'react';

import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import type { ServerTranslator } from '@/i18n/translator';

import { PracticeSessionPage } from '@/app/[locale]/(public)/practice/_components/PracticeSessionPage';
import { RelatedPracticeSection } from '@/app/[locale]/(public)/practice/_components/RelatedPracticeSection';
import { Divider, PageLayout, PageTitle, SectionTitle } from '@/app/[locale]/_components';
import { Breadcrumb } from '@/app/[locale]/_components/Breadcrumb';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { Locale, LocalePageProps, LocaleSearchPageProps } from '@/app/[locale]/_lib/types';

// ---------------------------------------------------------------------------
// Shared metadata factory
// ---------------------------------------------------------------------------

type MetadataConfig = {
  /** i18n key under "practice" namespace, e.g. "coordinateQuiz" */
  i18nKey: string;
  /** Canonical path without leading slash, e.g. "practice/coordinate-quiz/challenge" */
  canonicalPath: string;
  /** i18n key for the mode label, e.g. "modeTimed" or "modeTraining" */
  modeLabelKey: string;
  /** Optional robots meta tag override */
  robots?: Metadata['robots'];
};

function createPracticeSessionMetadata(config: MetadataConfig) {
  return async function generateMetadata({ params }: LocalePageProps): Promise<Metadata> {
    const { locale } = await params;
    setRequestLocale(locale);
    const t = await getTranslations({ locale });

    return {
      ...generateCanonicalMetadata({ locale, path: config.canonicalPath }),
      // practice.<i18nKey>.title / .description (i18nKey from each module's page config: boardSymmetry, coordinateQuiz, diagonalQuiz, legalMoves, quadrantAnchors, routePlanner, squareColors): practice.coordinateQuiz.title, practice.coordinateQuiz.description, practice.legalMoves.title, …; practice.<modeLabelKey>: practice.modeTimed, practice.modeTraining
      title: resolveTitle(
        `${t(`practice.${config.i18nKey}.title`)} - ${t(`practice.${config.modeLabelKey}`)}`,
        locale
      ),
      description: t(`practice.${config.i18nKey}.description`),
      ...(config.robots ? { robots: config.robots } : {}),
    };
  };
}

// ---------------------------------------------------------------------------
// Breadcrumb segment types
// ---------------------------------------------------------------------------

type BreadcrumbSegment = {
  /** i18n key for the label (resolved under "practice" or "navigation" namespace) */
  labelKey: string;
  /** Namespace to look up the labelKey. Defaults to "practice". */
  namespace?: 'practice' | 'navigation';
  /** Optional href for the breadcrumb link */
  href?: string;
};

/**
 * The trail of one page: Practice, the module's own page, then the segments
 * the page adds. The module's page is the first two parts of the canonical
 * path (`practice/<module>`), so a link to it cannot name another module.
 */
function resolveBreadcrumbs(
  config: Pick<MetadataConfig, 'i18nKey' | 'canonicalPath'> & {
    breadcrumbSegments: BreadcrumbSegment[];
  },
  t: ServerTranslator
) {
  const modulePath = config.canonicalPath.split('/').slice(0, 2).join('/');
  const segments: BreadcrumbSegment[] = [
    { labelKey: 'practice', namespace: 'navigation', href: '/practice' },
    { labelKey: `${config.i18nKey}.title`, href: `/${modulePath}` },
    ...config.breadcrumbSegments,
  ];
  return segments.map((seg) => {
    const ns = seg.namespace ?? 'practice';
    // navigation.practice; practice.<labelKey> from breadcrumbSegments: practice.modeTimed, practice.modeTraining, practice.<i18nKey>.title (practice.coordinateQuiz.title, practice.fen.title, …), practice.<i18nKey>.session (practice.boardSymmetry.session, …), practice.<i18nKey>.tutorial.title (practice.routePlanner.tutorial.title, …)
    const label =
      ns === 'navigation' ? t(`navigation.${seg.labelKey}`) : t(`practice.${seg.labelKey}`);
    return seg.href ? { label, href: seg.href } : { label };
  });
}

// ---------------------------------------------------------------------------
// Shared Page body for session-style pages (challenge, challenge session, training)
// ---------------------------------------------------------------------------

type SessionPageBodyConfig = {
  i18nKey: string;
  canonicalPath: string;
  breadcrumbSegments: BreadcrumbSegment[];
  showDivider?: boolean;
  renderContent: (context: {
    locale: Locale;
    searchParams: Record<string, string | string[] | undefined>;
    t: ServerTranslator;
  }) => ReactNode;
};

async function renderSessionPage(props: LocaleSearchPageProps, config: SessionPageBodyConfig) {
  const { locale } = await props.params;
  setRequestLocale(locale);
  const searchParams = await props.searchParams;
  const t = await getTranslations({ locale });

  const breadcrumbItems = resolveBreadcrumbs(config, t);

  return (
    <PracticeSessionPage
      locale={locale}
      // practice.<i18nKey>.title: practice.coordinateQuiz.title, practice.legalMoves.title, practice.squareColors.title, practice.diagonalQuiz.title, practice.boardSymmetry.title, practice.routePlanner.title, practice.quadrantAnchors.title
      title={t(`practice.${config.i18nKey}.title`)}
      breadcrumbItems={breadcrumbItems}
      {...(config.showDivider !== undefined ? { showDivider: config.showDivider } : {})}
    >
      {config.renderContent({ locale, searchParams, t })}
    </PracticeSessionPage>
  );
}

/**
 * Assemble the three exports a session-style page module needs from a body
 * config and its own metadata generator. Every session factory below ends
 * with these same six lines; only the metadata differs between them.
 */
function finishSessionPageFactory(
  config: SessionPageBodyConfig & { staticParams?: boolean },
  generateMetadata: (props: LocalePageProps) => Promise<Metadata>
) {
  const staticParams = config.staticParams !== false ? generateLocaleStaticParams : undefined;

  async function Page(props: LocaleSearchPageProps) {
    return renderSessionPage(props, config);
  }

  return { generateMetadata, generateStaticParams: staticParams, Page };
}

// ---------------------------------------------------------------------------
// Mode page factories (challenge, training)
// ---------------------------------------------------------------------------

type SessionModePageConfig = {
  /** i18n key under "practice" namespace, e.g. "coordinateQuiz" */
  i18nKey: string;
  /** Canonical path, e.g. "practice/coordinate-quiz/challenge" */
  canonicalPath: string;
  /** The breadcrumb after "Practice" and the module's page, which the factory puts first. */
  breadcrumbSegments: BreadcrumbSegment[];
  /** Whether to export generateStaticParams. Defaults to true. */
  staticParams?: boolean;
  /** Optional robots meta tag override */
  robots?: Metadata['robots'];
  /** Whether to show the divider in PracticeSessionPage. Defaults to true. */
  showDivider?: boolean;
  /** Render the inner component. Receives locale and resolved searchParams. */
  renderContent: (context: {
    locale: Locale;
    searchParams: Record<string, string | string[] | undefined>;
    t: ServerTranslator;
  }) => ReactNode;
};

/**
 * A timed challenge page and a training page differ in exactly one thing: the
 * mode label appended to the document title. Everything else — the config
 * they accept, the body they render, the three exports they return — is the
 * same, so the mode label is a value passed in rather than a second copy of
 * the factory.
 */
function createSessionModePage(config: SessionModePageConfig, modeLabelKey: string) {
  return finishSessionPageFactory(
    config,
    createPracticeSessionMetadata({
      i18nKey: config.i18nKey,
      canonicalPath: config.canonicalPath,
      modeLabelKey,
      robots: config.robots,
    })
  );
}

type ChallengePageConfig = SessionModePageConfig & {
  /** The module's route segment under `/practice`, e.g. `diagonal-quiz`. */
  practiceId: string;
};

/**
 * The challenge setup screen, followed by the other modules in its band.
 *
 * The related grid is here, on the setup screen, because of how readers
 * arrive: the leaderboard, a finished or abandoned session and the tutorial
 * all link straight to it, so it is often a reader checking a record rather
 * than one who chose this module a moment ago — and that reader is the one
 * most open to trying a neighbour instead.
 */
export function createPracticeChallengePage({ practiceId, ...config }: ChallengePageConfig) {
  return createSessionModePage(
    {
      ...config,
      renderContent: (context) => (
        <>
          {config.renderContent(context)}
          <RelatedPracticeSection locale={context.locale} practiceId={practiceId} />
        </>
      ),
    },
    'modeTimed'
  );
}

// ---------------------------------------------------------------------------
// Challenge session page factory
// ---------------------------------------------------------------------------

type ChallengeSessionPageConfig = SessionModePageConfig & {
  /** i18n key for the session label (resolved as practice.<i18nKey>.<sessionLabelKey>) */
  sessionLabelKey: string;
};

export function createPracticeChallengeSessionPage(config: ChallengeSessionPageConfig) {
  const generateMetadata = async function generateMetadata({
    params,
  }: LocalePageProps): Promise<Metadata> {
    const { locale } = await params;
    setRequestLocale(locale);
    const t = await getTranslations({ locale });

    return {
      ...generateCanonicalMetadata({ locale, path: config.canonicalPath }),
      // practice.<i18nKey>.title / .description / .<sessionLabelKey> (sessionLabelKey is 'session' in every config): practice.boardSymmetry.title, practice.boardSymmetry.description, practice.boardSymmetry.session, practice.coordinateQuiz.session, practice.legalMoves.session, practice.routePlanner.session, practice.squareColors.session, practice.diagonalQuiz.session, practice.quadrantAnchors.session
      title: resolveTitle(
        `${t(`practice.${config.i18nKey}.title`)} - ${t(`practice.${config.i18nKey}.${config.sessionLabelKey}`)}`,
        locale
      ),
      description: t(`practice.${config.i18nKey}.description`),
      ...(config.robots ? { robots: config.robots } : {}),
    };
  };

  return finishSessionPageFactory(config, generateMetadata);
}

// ---------------------------------------------------------------------------
// Tutorial page factory
// ---------------------------------------------------------------------------

type TutorialPageConfig = {
  /** i18n key under "practice" namespace, e.g. "diagonalQuiz" */
  i18nKey: string;
  /** Canonical path without leading slash, e.g. "practice/diagonal-quiz/tutorial" */
  canonicalPath: string;
  /** The breadcrumb after "Practice" and the module's page, which the factory puts first. */
  breadcrumbSegments: BreadcrumbSegment[];
  /**
   * i18n key for the description in metadata.
   * Resolved as `practice.<i18nKey>.<descriptionKey>`.
   * Defaults to "description".
   */
  descriptionKey?: string;
  /** Whether to wrap the content in a PagePanel. Defaults to true. */
  usePagePanel?: boolean;
  /** Render the section title. Receives translation function. Defaults to SectionTitle with tutorial.title. */
  renderSectionTitle?: (t: ServerTranslator) => ReactNode;
  /** Render the tutorial content. Receives locale. */
  renderTutorial: (locale: Locale) => ReactNode;
};

export function createPracticeTutorialPage(config: TutorialPageConfig) {
  const descriptionKey = config.descriptionKey ?? 'description';
  const usePagePanel = config.usePagePanel !== false;

  const generateMetadata = async function generateMetadata({
    params,
  }: LocalePageProps): Promise<Metadata> {
    const { locale } = await params;
    setRequestLocale(locale);
    const t = await getTranslations({ locale });

    // practice.<i18nKey>.title, practice.<i18nKey>.tutorial.title, practice.<i18nKey>.<descriptionKey> (default 'description'); i18nKey from the tutorial page configs: practice.boardSymmetry.tutorial.title, practice.diagonalQuiz.tutorial.title, practice.routePlanner.tutorial.title, practice.fen.tutorial.title, practice.knightTour.tutorial.title, practice.positionMemory.tutorial.title, practice.fen.description, …
    const title = `${t(`practice.${config.i18nKey}.title`)} - ${t(`practice.${config.i18nKey}.tutorial.title`)}`;
    const description = t(`practice.${config.i18nKey}.${descriptionKey}`);

    return {
      ...generateCanonicalMetadata({ locale, path: config.canonicalPath, title, description }),
      title: resolveTitle(title, locale),
      description,
    };
  };

  async function Page({ params }: LocalePageProps) {
    const { locale } = await params;
    setRequestLocale(locale);
    const t = await getTranslations({ locale });

    const breadcrumbItems = resolveBreadcrumbs(config, t);

    const sectionTitle = config.renderSectionTitle ? config.renderSectionTitle(t) : null;

    // practice.<i18nKey>.title and practice.<i18nKey>.tutorial.title, same set as the metadata above (practice.boardSymmetry.title, practice.boardSymmetry.tutorial.title, practice.fen.tutorial.title, …)
    if (usePagePanel) {
      return (
        <PageLayout
          title={t(`practice.${config.i18nKey}.title`)}
          locale={locale}
          breadcrumb={breadcrumbItems}
        >
          {sectionTitle ?? (
            <SectionTitle>{t(`practice.${config.i18nKey}.tutorial.title`)}</SectionTitle>
          )}
          {config.renderTutorial(locale)}
        </PageLayout>
      );
    }

    return (
      <div className="space-y-8">
        <PageTitle>{t(`practice.${config.i18nKey}.title`)}</PageTitle>
        {sectionTitle ?? (
          <SectionTitle>{t(`practice.${config.i18nKey}.tutorial.title`)}</SectionTitle>
        )}
        {config.renderTutorial(locale)}
        <Divider />
        <Breadcrumb items={breadcrumbItems} locale={locale} />
      </div>
    );
  }

  return { generateMetadata, generateStaticParams: generateLocaleStaticParams, Page };
}

// ---------------------------------------------------------------------------
// Training page factory
// ---------------------------------------------------------------------------

export function createPracticeTrainingPage(config: SessionModePageConfig) {
  return createSessionModePage(config, 'modeTraining');
}
