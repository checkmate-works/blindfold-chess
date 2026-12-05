import { renderWithIntl } from '@/i18n/__test-support__/render-with-intl';
import enMessages from '@/messages/en.json';
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AmbiguousMoveHint } from './AmbiguousMoveHint';

const copy = enMessages.play.ambiguousHint;

describe('AmbiguousMoveHint', () => {
  it('opens an explanation naming the moves the player could have meant', () => {
    act(() => {
      renderWithIntl(
        <AmbiguousMoveHint move="Nd2" candidates={['Nbd2', 'Nfd2']} onRead={vi.fn()} />,
        { locale: 'en' }
      );
    });

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: copy.prompt }));
    });

    expect(screen.getByRole('dialog')).toHaveTextContent(copy.title);
    expect(screen.getByText('Here, Nd2 could be Nbd2 / Nfd2.')).toBeInTheDocument();
  });

  it('counts as read once the explanation is closed', () => {
    const onRead = vi.fn();
    act(() => {
      renderWithIntl(
        <AmbiguousMoveHint move="Nd2" candidates={['Nbd2', 'Nfd2']} onRead={onRead} />,
        { locale: 'en' }
      );
    });

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: copy.prompt }));
    });
    expect(onRead).not.toHaveBeenCalled();

    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });

    expect(onRead).toHaveBeenCalledTimes(1);
  });
});
