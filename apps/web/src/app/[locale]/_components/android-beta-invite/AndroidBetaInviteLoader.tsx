import { ANDROID_BETA_PATH, DEFAULT_LOCALE } from '@/config';
import { isSupportedLocale } from '@/i18n/supported-locale';

import { AndroidBetaInvite } from './AndroidBetaInvite';
import { getAndroidBetaInviteCopy } from './android-beta-invite-copy';

/**
 * Server half of the Android early-access invitation: resolves the modal's
 * copy from the server-only `androidBeta` namespace and hands it to the
 * client half, which decides in the browser whether to open.
 *
 * The copy therefore travels in every page's payload (about 1 kB), for every
 * visitor, although only Android browsers use it. That is the price of
 * keeping the `[locale]` tree static: the server cannot know the device
 * without reading the User-Agent. The modal's code and images are not part of
 * that price; they load only when it opens.
 *
 * `async` and importing `next-intl/server` through the copy module, so it is
 * imported by file path, never through the `_components` barrel.
 */
export async function AndroidBetaInviteLoader({ locale }: { locale: string }) {
  const appLocale = isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;
  const copy = await getAndroidBetaInviteCopy(appLocale);
  return <AndroidBetaInvite copy={copy} href={`/${appLocale}/${ANDROID_BETA_PATH}`} />;
}
