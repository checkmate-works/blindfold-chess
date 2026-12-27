import type { RefObject } from 'react';
import { useCallback, useEffect } from 'react';

import { useEscapeKey } from './use-escape-key';

export function useDropdownClose(
  containerRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  setIsOpen: (open: boolean) => void
) {
  const close = useCallback(() => setIsOpen(false), [setIsOpen]);

  // A press outside the container closes it.
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) close();
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [containerRef, isOpen, close]);

  useEscapeKey(isOpen, close);
}
