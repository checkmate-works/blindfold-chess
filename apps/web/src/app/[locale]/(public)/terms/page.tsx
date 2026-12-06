/**
 * Terms of Service (利用規約, `/terms`)
 *
 * @description
 * Static terms of service. The last-updated date is {@link CURRENT_TERMS_VERSION},
 * the same value members accept, so the date shown and the version recorded
 * cannot drift apart.
 *
 * The section on user content and conduct states that objectionable content
 * is not tolerated, lists what is prohibited, how to report it, that reports
 * are reviewed within 24 hours, and the remedies (removal, suspension,
 * blocking). App store review expects terms that define and forbid
 * objectionable content.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { LastUpdated } from '@/app/[locale]/_components/LastUpdated';
import { ProseArticle } from '@/app/[locale]/_components/ProseArticle';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

export const generateStaticParams = generateLocaleStaticParams;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'terms', path: 'terms' });
}

export default async function TermsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'terms' });

  return (
    <PageLayout title={t('title')} locale={locale} breadcrumb={[{ label: t('title') }]}>
      <ProseArticle className="space-y-4">
        <SectionTitle>{t('acceptanceTitle')}</SectionTitle>
        <p>{t('acceptanceDescription')}</p>

        <SectionTitle>{t('serviceDescriptionTitle')}</SectionTitle>
        <p>{t('serviceDescriptionContent')}</p>

        <SectionTitle>{t('accountRegistrationTitle')}</SectionTitle>
        <p>{t('accountRegistrationDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('accountRegistrationItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('accountRegistrationItem2')}</li>
        </ul>

        <SectionTitle>{t('dataHandlingTitle')}</SectionTitle>
        <p>
          <strong className="font-semibold text-foreground">{t('dataHandlingWarning')}</strong>
        </p>
        <p>{t('dataHandlingDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('dataHandlingItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('dataHandlingItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('dataHandlingItem3')}</li>
          <li className="text-foreground/90 pl-2">{t('dataHandlingItem4')}</li>
          <li className="text-foreground/90 pl-2">{t('dataHandlingItem5')}</li>
        </ul>
        <p>{t('dataHandlingNote')}</p>

        <SectionTitle>{t('accountDeletionTitle')}</SectionTitle>
        <p>{t('accountDeletionDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('accountDeletionItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('accountDeletionItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('accountDeletionItem3')}</li>
        </ul>

        <SectionTitle>{t('userResponsibilitiesTitle')}</SectionTitle>
        <p>{t('userResponsibilitiesDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('userResponsibilitiesItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('userResponsibilitiesItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('userResponsibilitiesItem3')}</li>
        </ul>

        <SectionTitle>{t('prohibitedActivitiesTitle')}</SectionTitle>
        <p>{t('prohibitedActivitiesDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('prohibitedActivitiesItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('prohibitedActivitiesItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('prohibitedActivitiesItem3')}</li>
          <li className="text-foreground/90 pl-2">{t('prohibitedActivitiesItem4')}</li>
        </ul>

        <SectionTitle>{t('userContentTitle')}</SectionTitle>
        <p>{t('userContentDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('userContentItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('userContentItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('userContentItem3')}</li>
          <li className="text-foreground/90 pl-2">{t('userContentItem4')}</li>
          <li className="text-foreground/90 pl-2">{t('userContentItem5')}</li>
          <li className="text-foreground/90 pl-2">{t('userContentItem6')}</li>
          <li className="text-foreground/90 pl-2">{t('userContentItem7')}</li>
        </ul>
        <p>{t('userContentReporting')}</p>
        <p>{t('userContentEnforcement')}</p>
        <p>{t('userContentBlocking')}</p>

        <SectionTitle>{t('intellectualPropertyTitle')}</SectionTitle>
        <p>{t('intellectualPropertyDescription')}</p>

        <SectionTitle>{t('disclaimerTitle')}</SectionTitle>
        <p>{t('disclaimerDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('disclaimerItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('disclaimerItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('disclaimerItem3')}</li>
        </ul>

        <SectionTitle>{t('limitationOfLiabilityTitle')}</SectionTitle>
        <p>{t('limitationOfLiabilityDescription')}</p>

        <SectionTitle>{t('serviceChangesTitle')}</SectionTitle>
        <p>{t('serviceChangesDescription')}</p>

        <SectionTitle>{t('terminationTitle')}</SectionTitle>
        <p>{t('terminationDescription')}</p>

        <SectionTitle>{t('governingLawTitle')}</SectionTitle>
        <p>{t('governingLawDescription')}</p>

        <SectionTitle>{t('changesTitle')}</SectionTitle>
        <p>{t('changesDescription')}</p>

        <div className="text-right">
          <LastUpdated locale={locale} date={CURRENT_TERMS_VERSION} />
        </div>
      </ProseArticle>
    </PageLayout>
  );
}
