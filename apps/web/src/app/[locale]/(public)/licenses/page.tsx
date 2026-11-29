/**
 * Open Source Licenses (オープンソースライセンス, `/licenses`)
 *
 * @description
 * Static page listing the open-source software delivered to the browser and its licence terms:
 * the engines and the Maia weights first, written by hand because they are served as files
 * rather than bundled, then every library of the client bundle, generated from the build's
 * source maps by `pnpm bundle-licenses` (`scripts/bundle-licenses.ts`), with the full texts in
 * `public/licenses/third-party-notices.txt`, and the self-hosted Inter font.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { LastUpdated } from '@/app/[locale]/_components/LastUpdated';
import { ProseArticle } from '@/app/[locale]/_components/ProseArticle';
import { TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

import { BUNDLED_PACKAGES } from './_lib/generated/bundled-packages';

export const generateStaticParams = generateLocaleStaticParams;

/** Date this page was last revised (single source of truth, not per-locale). */
const LAST_UPDATED = '2026-11-29';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'licenses', path: 'licenses' });
}

type ComponentEntry = {
  name: string;
  description: string;
  sourceUrl: string;
  license: string;
};

export default async function LicensesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'licenses' });

  const components: ComponentEntry[] = [
    {
      name: t('stockfishName'),
      description: t('stockfishDescription'),
      sourceUrl: 'https://github.com/official-stockfish/Stockfish',
      license: t('licenseValue'),
    },
    {
      name: t('lc0Name'),
      description: t('lc0Description'),
      sourceUrl: 'https://github.com/LeelaChessZero/lc0',
      license: t('licenseValue'),
    },
    {
      name: t('maiaName'),
      description: t('maiaDescription'),
      sourceUrl: 'https://github.com/CSSLab/maia-chess',
      license: t('licenseValue'),
    },
    {
      name: t('libheifName'),
      description: t('libheifDescription'),
      sourceUrl: 'https://github.com/strukturag/libheif',
      license: t('lgplLicenseValue'),
    },
  ];

  const fonts: ComponentEntry[] = [
    {
      name: t('interName'),
      description: t('interDescription'),
      sourceUrl: 'https://github.com/rsms/inter',
      license: t('oflLicenseValue'),
    },
  ];

  const renderCards = (entries: ComponentEntry[]) => (
    <ul className="list-none ml-0 space-y-6 not-prose">
      {entries.map((c) => (
        <li
          key={c.sourceUrl}
          className="border border-border rounded-md p-4 bg-card text-foreground/90"
        >
          <h3 className="font-semibold text-foreground">{c.name}</h3>
          <p className="mt-2 text-sm">{c.description}</p>
          <dl className="mt-3 text-sm space-y-1">
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">{t('sourceCodeLabel')}</dt>
              <dd>
                <a
                  href={c.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={TEXT_LINK_MUTED_CLASSES}
                >
                  {c.sourceUrl}
                </a>
              </dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">{t('licenseLabel')}</dt>
              <dd>{c.license}</dd>
            </div>
          </dl>
        </li>
      ))}
    </ul>
  );

  return (
    <PageLayout title={t('title')} locale={locale} breadcrumb={[{ label: t('title') }]}>
      <ProseArticle className="space-y-4">
        <SectionTitle>{t('overviewTitle')}</SectionTitle>
        <p>{t('introduction')}</p>

        <SectionTitle>{t('componentsTitle')}</SectionTitle>
        <p>{t('componentsIntro')}</p>

        {renderCards(components)}

        <SectionTitle>{t('complianceTitle')}</SectionTitle>
        <p>{t('complianceIntro')}</p>
        <p>{t('lgplComplianceNote')}</p>
        <p>
          <a
            href="/licenses/gpl-3.0.txt"
            target="_blank"
            rel="noopener noreferrer"
            className={TEXT_LINK_MUTED_CLASSES}
          >
            {t('viewFullLicense')}
          </a>
          {' / '}
          <a
            href="https://www.gnu.org/licenses/gpl-3.0.html"
            target="_blank"
            rel="noopener noreferrer"
            className={TEXT_LINK_MUTED_CLASSES}
          >
            {t('viewFullLicenseGnu')}
          </a>
        </p>

        <SectionTitle>{t('librariesTitle')}</SectionTitle>
        <p>{t('librariesIntro')}</p>
        <p>
          <a
            href="/licenses/third-party-notices.txt"
            target="_blank"
            rel="noopener noreferrer"
            className={TEXT_LINK_MUTED_CLASSES}
          >
            {t('viewThirdPartyNotices')}
          </a>
        </p>
        <ul className="list-none ml-0 not-prose divide-y divide-border border border-border rounded-md bg-card text-sm">
          {BUNDLED_PACKAGES.map((p) => (
            <li
              key={`${p.name}@${p.version}@${p.bundledIn ?? ''}`}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2"
            >
              <span className="min-w-0 break-words">
                {p.url ? (
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={TEXT_LINK_MUTED_CLASSES}
                  >
                    {p.name}
                  </a>
                ) : (
                  <span className="text-foreground">{p.name}</span>
                )}{' '}
                <span className="text-muted-foreground">
                  {p.bundledIn === null ? p.version : t('bundledIn', { host: p.bundledIn })}
                </span>
              </span>
              <span className="text-muted-foreground">{p.license}</span>
            </li>
          ))}
        </ul>

        <SectionTitle>{t('fontsTitle')}</SectionTitle>
        {renderCards(fonts)}

        <div className="text-right">
          <LastUpdated locale={locale} date={LAST_UPDATED} />
        </div>
      </ProseArticle>
    </PageLayout>
  );
}
