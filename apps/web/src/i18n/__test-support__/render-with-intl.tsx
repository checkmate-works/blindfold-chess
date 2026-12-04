import type { ReactElement, ReactNode } from 'react';

import { NextIntlClientProvider } from 'next-intl';

import { IntlAvailableContext } from '@/i18n/IntlAvailableContext';
import enMessages from '@/messages/en.json';
import esMessages from '@/messages/es.json';
import jaMessages from '@/messages/ja.json';
import ptBRMessages from '@/messages/pt-BR.json';
import { type RenderOptions, type RenderResult, render } from '@testing-library/react';

const MESSAGES = {
  en: enMessages,
  es: esMessages,
  ja: jaMessages,
  'pt-BR': ptBRMessages,
} as const;

export type IntlTestLocale = keyof typeof MESSAGES;

/**
 * Mounts a real `NextIntlClientProvider` loaded with the shipped message file
 * for `locale`, plus the `IntlAvailableContext` flag that production's
 * `<Providers>` sets just inside it.
 *
 * Both layers are needed. `useSafeTranslations` / `useSafeLocale` read
 * `IntlAvailableContext`, whose default is `false`, and take their
 * key-echoing fallback while it is; the `NextIntlClientProvider` alone never
 * flips it. So a test that wants real copy has to mount the two together,
 * exactly as production does. A test that only needs identity keys should
 * mock `@/i18n/use-safe-translations` instead (its `__mocks__` file says why
 * a `next-intl` mock does not reach the wrapper).
 *
 * The real messages are used on purpose: a key missing from the catalog, or
 * a typo in a namespace, fails here instead of passing against a hand-written
 * stub. `timeZone` is pinned to UTC so date output does not depend on the
 * machine running the test.
 */
export function IntlTestProvider({
  locale = 'en',
  children,
}: {
  locale?: IntlTestLocale;
  children: ReactNode;
}) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={MESSAGES[locale] as unknown as Record<string, unknown>}
      timeZone="UTC"
    >
      <IntlAvailableContext.Provider value={true}>{children}</IntlAvailableContext.Provider>
    </NextIntlClientProvider>
  );
}

/** `render` inside {@link IntlTestProvider}. */
export function renderWithIntl(
  ui: ReactElement,
  {
    locale = 'en',
    ...renderOptions
  }: { locale?: IntlTestLocale } & Omit<RenderOptions, 'wrapper'> = {}
): RenderResult {
  return render(ui, {
    ...renderOptions,
    wrapper: ({ children }) => <IntlTestProvider locale={locale}>{children}</IntlTestProvider>,
  });
}

/** A `renderHook` `wrapper` that provides the same real-messages context. */
export function intlWrapper(locale: IntlTestLocale = 'en') {
  return function IntlWrapper({ children }: { children: ReactNode }) {
    return <IntlTestProvider locale={locale}>{children}</IntlTestProvider>;
  };
}
