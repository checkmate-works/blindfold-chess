import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ChallengeSessionVeil } from './ChallengeSessionVeil';

vi.mock('@/i18n/use-safe-translations');

/**
 * These assertions encode the properties the veil was consolidated to
 * guarantee. Each one had already regressed independently across the seven
 * hand-rolled copies this component replaced, so they are pinned rather than
 * left to review.
 */
describe('ChallengeSessionVeil', () => {
  const veilOf = (container: HTMLElement) =>
    container.querySelector(':scope > div > div:last-of-type') as HTMLElement;

  it('does not animate the veil, so it cannot outlive the curtain that unmounts in one frame', () => {
    const { container } = render(
      <ChallengeSessionVeil isPaused>
        <p>content</p>
      </ChallengeSessionVeil>
    );

    // A `transition` here resolves for 300ms after `BoardOverlay` has already
    // returned null — a trailing blur that reads as a layout shift.
    expect(veilOf(container).className).not.toMatch(/transition|duration/);
  });

  // A stopped timer over a readable question is free study time. All three
  // parts are load-bearing — dropping any one of them puts the question back
  // on screen.
  it('hides the question while paused', () => {
    const { container } = render(
      <ChallengeSessionVeil isPaused>
        <p>content</p>
      </ChallengeSessionVeil>
    );

    expect(veilOf(container).className).toContain('blur-md');
    expect(veilOf(container).className).toContain('grayscale');
    expect(veilOf(container).className).toContain('opacity-50');
  });

  // The pre-run countdown is not this veil's job any more: the question is
  // not rendered until it ends, so the session around it stays legible.
  it('leaves the content unveiled while not paused', () => {
    const { container } = render(
      <ChallengeSessionVeil isPaused={false}>
        <p>content</p>
      </ChallengeSessionVeil>
    );

    expect(veilOf(container).className).toBe('');
  });
});
