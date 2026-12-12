import { Suspense } from 'react';

import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { ConsentSettingsButton } from '@/app/_components/ConsentSettingsButton';
import { DEFAULT_LOCALE, SITE_DOMAIN } from '@/config';
import { isSupportedLocale } from '@/i18n/supported-locale';
import { FaGithub } from 'react-icons/fa';

import { LanguageSwitcher } from './LanguageSwitcher';
import { AppDownloadPanel } from './app-download/AppDownloadPanel';

type Props = {
  locale: string;
  hideLanguageSwitcher?: boolean;
};

export async function Footer({ locale, hideLanguageSwitcher }: Props) {
  const [
    tFooter,
    tManual,
    tGlossary,
    tAnnouncements,
    tFaq,
    tContact,
    tPrivacy,
    tTerms,
    tCompany,
    tAffiliate,
    tLicenses,
    tConsent,
  ] = await Promise.all([
    getTranslations({ locale, namespace: 'Footer' }),
    getTranslations({ locale, namespace: 'manual' }),
    getTranslations({ locale, namespace: 'glossary' }),
    getTranslations({ locale, namespace: 'announcements' }),
    getTranslations({ locale, namespace: 'faq' }),
    getTranslations({ locale, namespace: 'contact' }),
    getTranslations({ locale, namespace: 'privacy' }),
    getTranslations({ locale, namespace: 'terms' }),
    getTranslations({ locale, namespace: 'company' }),
    getTranslations({ locale, namespace: 'affiliateDisclosure' }),
    getTranslations({ locale, namespace: 'licenses' }),
    getTranslations({ locale, namespace: 'consent' }),
  ]);

  const isContactFormEnabled = !!process.env.RESEND_API_KEY;
  /*
    `locale` arrives as a plain string here (callers pass a URL segment or a
    landing-page-resolved language), while the App Store badge is chosen from
    an exhaustive map over `Locale`. A segment outside `SUPPORTED_LOCALES`
    already 404s in the layout, so this only decides what the badge would be
    in a case that never renders.
  */
  const appLocale = isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;

  return (
    <footer className="bg-card border-t border-border mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/*
          Category columns. Low-intent links: opt out of viewport prefetch —
          the footer is mounted on nearly every page, so its links all enter
          the viewport on any scroll to the bottom, and each prefetch costs an
          Edge auth round trip plus a partial dynamic render for a link that is
          rarely clicked.
        */}
        <nav className="grid grid-cols-2 gap-8 md:grid-cols-4">
          {/* Resources */}
          <div>
            <h3 className="text-sm font-semibold text-foreground">{tFooter('resources')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>
                <Link
                  href={`/${locale}/manual`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tManual('title')}
                </Link>
              </li>
              <li>
                <Link
                  href={`/${locale}/glossary`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tGlossary('title')}
                </Link>
              </li>
              <li>
                <Link
                  href={`/${locale}/announcements`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tAnnouncements('pageTitle')}
                </Link>
              </li>
            </ul>
          </div>

          {/* Support */}
          <div>
            <h3 className="text-sm font-semibold text-foreground">{tFooter('support')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>
                <Link
                  href={`/${locale}/faq`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tFaq('title')}
                </Link>
              </li>
              {isContactFormEnabled && (
                <li>
                  <Link
                    href={`/${locale}/contact`}
                    prefetch={false}
                    className="hover:text-foreground transition-colors"
                  >
                    {tContact('title')}
                  </Link>
                </li>
              )}
              <li>
                <Link
                  href={`/${locale}/support`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tFooter('supportUs')}
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal */}
          <div>
            <h3 className="text-sm font-semibold text-foreground">{tFooter('legal')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>
                <Link
                  href={`/${locale}/terms`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tTerms('title')}
                </Link>
              </li>
              <li>
                <Link
                  href={`/${locale}/privacy`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tPrivacy('title')}
                </Link>
              </li>
              <li>
                <Link
                  href={`/${locale}/company`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tCompany('title')}
                </Link>
              </li>
              <li>
                <Link
                  href={`/${locale}/affiliate-disclosure`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tAffiliate('title')}
                </Link>
              </li>
              <li>
                <Link
                  href={`/${locale}/licenses`}
                  prefetch={false}
                  className="hover:text-foreground transition-colors"
                >
                  {tLicenses('title')}
                </Link>
              </li>
              <li>
                {/*
                  Not a page — it erases the consent cookie so the banner comes
                  back. Styled as its siblings because it sits in the same nav
                  list and reads as one more entry in it.
                */}
                <ConsentSettingsButton
                  label={tConsent('settings')}
                  className="hover:text-foreground transition-colors"
                />
              </li>
            </ul>
          </div>

          {/*
            App. Takes a whole row below `md` rather than sharing one with the
            Legal column: the badge plus the QR code is wider than a link
            column, and squeezing it into half the width shrinks the badge
            below the 40px floor Apple sets for it.
          */}
          <div className="col-span-2 md:col-span-1">
            <h3 className="text-sm font-semibold text-foreground">{tFooter('app')}</h3>
            <div className="mt-3">
              <AppDownloadPanel locale={appLocale} size="sm" align="start" />
            </div>
          </div>
        </nav>

        {/* Divider */}
        <div className="mt-8 border-t border-border pt-6">
          {/* Social & Language */}
          <div className="flex justify-between items-center">
            <a
              href="https://github.com/checkmate-works/blindfold-chess"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground transition-colors"
              aria-label="GitHub"
            >
              <FaGithub className="h-5 w-5" />
            </a>

            {!hideLanguageSwitcher && (
              <Suspense fallback={null}>
                <LanguageSwitcher currentLocale={locale} />
              </Suspense>
            )}
          </div>

          {/* Copyright & Disclaimer */}
          <div className="mt-4 text-center text-xs text-muted-foreground space-y-1">
            <p>{tAffiliate('footerText')}</p>
            <p>
              © {new Date().getFullYear()} {SITE_DOMAIN}
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
