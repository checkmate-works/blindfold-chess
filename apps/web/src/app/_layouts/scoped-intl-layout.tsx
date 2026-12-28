import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';

import type { IntlScopeId } from '@/app/[locale]/_lib/i18n-scopes';
import { pickScopedMessages } from '@/app/[locale]/_lib/i18n-scopes';

/**
 * Nested next-intl provider serving one route subtree's dictionary.
 *
 * The root layout ships only `GLOBAL_CLIENT_NAMESPACES` (~10 KB); each heavy
 * subtree re-provides its own set from `INTL_SCOPES` here. next-intl's
 * provider REPLACES the parent dictionary for everything below it (no merge),
 * which is why the scope lists in `i18n-scopes.ts` are self-sufficient.
 *
 * `locale` has to be passed along with the messages. Left out, it is not
 * inherited from the root `IntlThemeShell` provider: next-intl's provider for
 * Server Components fills it in from the request. When a link brings the
 * visitor into this subtree, only the subtree is rendered, without the root
 * layout that says which locale the request is for, and the answer is the
 * default one. The page then looks right, but every link target its client
 * code builds (`useRouter().push`) leads to the English site.
 *
 * `onError` and `getMessageFallback` do inherit from the root provider at
 * runtime (`use-intl` falls back to the parent context per prop). They could
 * not be passed here anyway: this is a Server Component and function props
 * don't serialize. `timeZone` comes from `@/i18n/request`, the same for every
 * locale.
 *
 * `getMessages({ locale })` takes the locale explicitly, so this stays
 * static-generation-safe (no `headers()`/`cookies()` read — see the "No
 * dynamic-API reads in the shared [locale] tree" rule in CLAUDE.md), and
 * next-intl caches the loaded dictionary per request, so nested layouts add
 * no I/O over the root layout's own call.
 *
 * Subtrees whose layout is nothing but providers spell this out as a small
 * explicit component (see e.g. `(public)/chunks/layout.tsx`) rather than
 * going through a factory: `game-preferences-coverage.test.ts` verifies
 * provider coverage by scanning layout sources for the provider token, and
 * an explicit component keeps that scan — and grep — honest.
 */
export async function ScopedIntlProvider({
  scope,
  locale,
  children,
}: {
  scope: IntlScopeId;
  locale: string;
  children: React.ReactNode;
}) {
  const allMessages = await getMessages({ locale });
  return (
    <NextIntlClientProvider locale={locale} messages={pickScopedMessages(allMessages, scope)}>
      {children}
    </NextIntlClientProvider>
  );
}
