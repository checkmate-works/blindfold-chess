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

  it('draws a verdict mark written as an image with no source, before its words', () => {
    const { container } = render(
      <MarkdownRenderer
        content={
          '| Item | Details |\n| --- | --- |\n| Result | ![icon:correct]() Legal Move |\n| Result | ![icon:incorrect]() Illegal Move |'
        }
      />
    );

    const cells = container.querySelectorAll('td');
    expect(cells[1].querySelector('svg.text-success')).not.toBeNull();
    expect(cells[1]).toHaveTextContent('Legal Move');
    expect(cells[3].querySelector('svg.text-destructive')).not.toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });
});
