import { useEffect } from 'react';

/**
 * Calls `onEscape` when Escape is pressed anywhere on the page while `active`,
 * for a dialog, a drawer or a popup that Escape closes. It listens on the
 * window, so focus may be on any element, or on none.
 */
export function useEscapeKey(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEscape();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [active, onEscape]);
}
