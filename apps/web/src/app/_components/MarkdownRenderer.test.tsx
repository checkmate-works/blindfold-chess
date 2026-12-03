import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MarkdownRenderer } from './MarkdownRenderer';

vi.mock('./MarkdownDemoImage', () => ({ MarkdownDemoImage: () => null }));

describe('MarkdownRenderer images', () => {
  it('draws an App Store badge at its own size, inside its link', () => {
    render(
      <MarkdownRenderer content="[![Download on the App Store](/badges/app-store-download-en.svg)](https://apps.apple.com/app/id6837850874)" />
    );

    const badge = screen.getByRole('img', { name: 'Download on the App Store' });
    expect(badge).toHaveAttribute('width', '120');
    expect(badge).toHaveAttribute('height', '40');
    expect(badge).toHaveClass('h-12', 'w-auto');
    expect(badge.parentElement?.tagName).toBe('A');
    expect(badge.closest('a')).toHaveAttribute('href', 'https://apps.apple.com/app/id6837850874');
  });

  it('keeps other SVGs in the square diagram frame', () => {
    render(<MarkdownRenderer content="![Diagram](/images/diagram.svg)" />);

    const image = screen.getByRole('img', { name: 'Diagram' });
    expect(image.parentElement).toHaveClass('aspect-square');
  });
});
