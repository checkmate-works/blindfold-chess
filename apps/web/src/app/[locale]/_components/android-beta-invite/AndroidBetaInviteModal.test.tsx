import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type AndroidBetaInviteCopy, AndroidBetaInviteModal } from './AndroidBetaInviteModal';

const COPY: AndroidBetaInviteCopy = {
  heading: 'Android app: early access is open',
  slides: [
    {
      title: 'Play feels better in the app',
      body: 'Body one.',
      image: { src: '/game.webp', alt: 'The play screen', width: 540, height: 995 },
      position: '1 / 2',
    },
    {
      title: 'Climb the ranks',
      body: 'Body two.',
      image: { src: '/dojo.webp', alt: 'The Dojo screen', width: 540, height: 995 },
      position: '2 / 2',
    },
  ],
  carouselLabel: 'About the Android app',
  previous: 'Previous',
  next: 'Next',
  cta: 'See how to join',
  later: 'Not now',
  dontShowAgain: "Don't show this again",
};

function renderModal(overrides: Partial<Parameters<typeof AndroidBetaInviteModal>[0]> = {}) {
  const onDismiss = vi.fn();
  const onAccept = vi.fn();
  render(
    <AndroidBetaInviteModal
      isOpen
      copy={COPY}
      href="/en/android-beta"
      onDismiss={onDismiss}
      onAccept={onAccept}
      {...overrides}
    />
  );
  return { onDismiss, onAccept };
}

describe('AndroidBetaInviteModal', () => {
  it('renders nothing while closed', () => {
    renderModal({ isOpen: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names the dialog by its heading and shows every slide with its screenshot', () => {
    renderModal();
    expect(screen.getByRole('dialog', { name: COPY.heading })).toBeTruthy();
    for (const slide of COPY.slides) {
      expect(screen.getByRole('heading', { name: slide.title })).toBeTruthy();
      expect(screen.getByRole('img', { name: slide.image.alt })).toBeTruthy();
    }
  });

  it('links to the early-access page and reports the click', () => {
    const { onAccept, onDismiss } = renderModal();
    const link = screen.getByRole('link', { name: COPY.cta });
    expect(link.getAttribute('href')).toBe('/en/android-beta');
    fireEvent.click(link);
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('dismisses without the opt-out while the checkbox is clear', () => {
    const { onDismiss } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: COPY.later }));
    expect(onDismiss).toHaveBeenCalledWith(false);
  });

  it('passes the opt-out along when the checkbox is ticked', () => {
    const { onDismiss } = renderModal();
    fireEvent.click(screen.getByRole('checkbox', { name: COPY.dontShowAgain }));
    fireEvent.click(screen.getByRole('button', { name: COPY.later }));
    expect(onDismiss).toHaveBeenCalledWith(true);
  });

  it('carries the checkbox state when closed with Escape', () => {
    const { onDismiss } = renderModal();
    fireEvent.click(screen.getByRole('checkbox', { name: COPY.dontShowAgain }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledWith(true);
  });

  it('follows the scroll position: the arrows and the current dot track the slide in view', () => {
    renderModal();
    const previous = screen.getByRole('button', { name: COPY.previous }) as HTMLButtonElement;
    const next = screen.getByRole('button', { name: COPY.next }) as HTMLButtonElement;
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    // jsdom lays nothing out, so give the scroller a width and a position.
    const scroller = screen.getByRole('heading', { name: COPY.slides[0].title }).parentElement!
      .parentElement as HTMLDivElement;
    Object.defineProperty(scroller, 'clientWidth', { value: 300 });
    scroller.scrollLeft = 300;
    fireEvent.scroll(scroller);

    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(true);
    expect(
      screen.getByRole('button', { name: COPY.slides[1].position }).getAttribute('aria-current')
    ).toBe('true');
  });
});
