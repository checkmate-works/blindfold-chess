import type { ReactElement } from 'react';

import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({ getMessages: async () => ({}) }));

const { ScopedIntlProvider } = await import('./scoped-intl-layout');

describe('ScopedIntlProvider', () => {
  // Without it, a page reached through a link sends its visitor to the English site.
  it('names the locale and does not leave it to next-intl', async () => {
    const provider = (await ScopedIntlProvider({
      scope: 'practice',
      locale: 'ja',
      children: null,
    })) as ReactElement<{ locale?: string }>;
    expect(provider.props.locale).toBe('ja');
  });
});
