// @vitest-environment jsdom
/**
 * "Play again" remounts the review to reset it, and a remount resets every
 * piece of state the review owns — including the auto-opponent toggle. The
 * session therefore takes the toggle's value back from the finished run and
 * mounts the next run with it, so a user who switched it mid-review does not
 * find it silently switched back.
 *
 * RecallClient is replaced by a stub that records the props it was mounted
 * with and exposes `onRestart`, so the test drives exactly the hand-off
 * between the two components.
 */
import type { ReactNode } from 'react';

import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RecallSessionClient } from './RecallSessionClient';

type StubProps = {
  autoOpponent: boolean;
  initialOffset?: number;
  onRestart?: (current: { autoOpponent: boolean }) => void;
};

const mounts: StubProps[] = [];

vi.mock('./RecallClient', () => ({
  RecallClient: (props: StubProps) => {
    mounts.push(props);
    return null;
  },
}));
vi.mock('@/i18n/use-safe-translations');
vi.mock('@/app/[locale]/_components/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/app/[locale]/_components/HelpTourButton', () => ({
  HelpTourButton: () => null,
}));

function renderSession(initialAutoOpponent: boolean) {
  mounts.length = 0;
  render(
    <RecallSessionClient
      locale="en"
      pgn=""
      moves={['e4', 'e5']}
      playerColor="white"
      initialOffset={2}
      initialAutoOpponent={initialAutoOpponent}
      breadcrumbItems={[]}
    />
  );
}

const latest = () => mounts[mounts.length - 1];

describe('RecallSessionClient', () => {
  it('mounts the review with the auto-opponent value it was given', () => {
    renderSession(true);
    expect(latest().autoOpponent).toBe(true);
  });

  it('starts the next run with the toggle the finished run ended on', () => {
    renderSession(true);
    act(() => latest().onRestart?.({ autoOpponent: false }));
    expect(latest().autoOpponent).toBe(false);
    expect(latest().initialOffset).toBe(0);

    act(() => latest().onRestart?.({ autoOpponent: true }));
    expect(latest().autoOpponent).toBe(true);
  });
});
