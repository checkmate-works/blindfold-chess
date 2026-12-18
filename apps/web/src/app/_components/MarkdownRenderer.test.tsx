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

describe('MarkdownRenderer phone-framed screenshots', () => {
  it('draws an image titled "phone" tall, in a bezel, instead of the 16:9 box', () => {
    render(
      <MarkdownRenderer
        content={'![Voice input](/images/android-beta/app-voice-en.webp "phone")'}
      />
    );

    const image = screen.getByRole('img', { name: 'Voice input' });
    expect(image).toHaveClass('h-64', 'w-auto', 'border-4');
    expect(image.parentElement).toHaveClass('bg-muted');
    expect(image.parentElement).not.toHaveClass('aspect-video');
    expect(image.parentElement?.tagName).toBe('DIV');
  });

  it('keeps an image without the title in the 16:9 box', () => {
    render(<MarkdownRenderer content="![Voice input](/images/android-beta/app-voice-en.webp)" />);

    const image = screen.getByRole('img', { name: 'Voice input' });
    expect(image.parentElement).toHaveClass('aspect-video');
    expect(image).not.toHaveClass('border-4');
  });

  it('keeps an image with any other title in the 16:9 box', () => {
    render(<MarkdownRenderer content={'![Voice input](/images/a.webp "A caption")'} />);

    expect(screen.getByRole('img', { name: 'Voice input' }).parentElement).toHaveClass(
      'aspect-video'
    );
  });

  it('puts phone images of one paragraph side by side, on one line or on consecutive lines', () => {
    const { container } = render(
      <MarkdownRenderer
        content={
          '![One](/images/a.webp "phone") ![Two](/images/b.webp "phone")\n![Three](/images/c.webp "phone")'
        }
      />
    );

    const rows = container.querySelectorAll('div.flex');
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelectorAll('img')).toHaveLength(3);
    // Three in a row are shorter on a narrow screen so the row still fits.
    expect(screen.getByRole('img', { name: 'Three' })).toHaveClass('h-40', 'sm:h-64');
  });

  it('frames a phone image inside a sentence without taking the paragraph over', () => {
    render(<MarkdownRenderer content={'See ![Shot](/images/a.webp "phone") here.'} />);

    const image = screen.getByRole('img', { name: 'Shot' });
    expect(image).toHaveClass('border-4');
    expect(image.parentElement?.tagName).toBe('P');
  });
});
