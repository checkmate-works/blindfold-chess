import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TiptapRenderer } from './TiptapRenderer';

vi.mock('react-tweet', () => ({ Tweet: ({ id }: { id: string }) => <div data-tweet={id} /> }));

function renderEmbed(attrs: Record<string, unknown>) {
  return render(
    <TiptapRenderer content={{ type: 'doc', content: [{ type: 'twitterEmbed', attrs }] }} />
  );
}

describe('TiptapRenderer: X embed without a tweet id', () => {
  it('links to the stored URL when it is an absolute https URL', () => {
    const url = 'https://x.com/someone/status/1';
    const { container } = renderEmbed({ url });

    expect(container.querySelector('a')?.getAttribute('href')).toBe(url);
  });

  // The stored document is not validated on save, so the renderer is where a
  // scheme that would run script on click has to be stopped.
  it.each([
    ['a javascript: URL', 'javascript:alert(document.cookie)'],
    ['a data: URL', 'data:text/html,<script>alert(1)</script>'],
    ['a site-relative path', '/admin'],
    ['a non-string value', 42],
  ])('renders no link for %s', (_, url) => {
    const { container } = renderEmbed({ url });

    expect(container.querySelector('a')).toBeNull();
  });
});
