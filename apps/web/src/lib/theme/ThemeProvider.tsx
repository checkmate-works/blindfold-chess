'use client';

import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';

import {
  type ResolvedTheme,
  THEME_DARK_CLASS,
  THEME_LIGHT_CLASS,
  THEME_STORAGE_KEY,
  type Theme,
} from './constants';

// Minimal replacement for next-themes. Intentionally omits features we do not
// use (forced themes, custom themes, system-event nonce, etc.) and, crucially,
// does NOT render a bootstrap <script> in the React tree — that is handled by
// <ThemeScript /> in each root layout (a Server Component).

type ThemeContextValue = {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  // Accepts a string for API parity with next-themes (some call sites pass
  // values from a runtime-widened array); invalid values are coerced to
  // 'system'.
  setTheme: (theme: string) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return THEME_LIGHT_CLASS;
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? THEME_DARK_CLASS
    : THEME_LIGHT_CLASS;
}

function readStoredTheme(): Theme {
  const stored = localStorageAdapter.get(THEME_STORAGE_KEY);
  if (stored === 'light' || stored === 'dark' || stored === 'system') {
    return stored;
  }
  return 'system';
}

function applyTheme(resolved: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove(THEME_LIGHT_CLASS, THEME_DARK_CLASS);
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
}

type ProviderProps = {
  children: ReactNode;
  /**
   * When true, transitions are briefly disabled while switching themes to
   * avoid animated flicker. Kept for API parity with next-themes.
   */
  disableTransitionOnChange?: boolean;
};

export function ThemeProvider({ children, disableTransitionOnChange = false }: ProviderProps) {
  // `theme` is the user's preference ('system' | 'light' | 'dark').
  // Start from 'system' so SSR and the first client render agree; the
  // ThemeScript has already applied the real class on <html> before paint.
  const [theme, setThemeState] = useState<Theme>('system');
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(THEME_LIGHT_CLASS);

  // Hydrate from localStorage + matchMedia after mount, and put the class
  // back on <html>. On a first load ThemeScript already did that before
  // paint, so the write is a no-op — but this provider also mounts fresh
  // whenever React remounts <html> on the client (a `[locale]` change, or a
  // hydration failure at the root), and React strips every attribute off a
  // remounted <html> before applying its own props. `class` and `style`
  // are not React props here, so without this the page snaps to the
  // light theme with no way back short of a reload. Same mechanism as
  // `data-consent`; see `syncConsentAttribute` in `@/lib/consent`.
  useEffect(() => {
    const stored = readStoredTheme();
    const resolved = stored === 'system' ? getSystemTheme() : stored;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setThemeState(stored);
    setResolvedTheme(resolved);
    applyTheme(resolved);
  }, []);

  // React to OS-level theme changes when in 'system' mode.
  useEffect(() => {
    if (theme !== 'system' || typeof window === 'undefined') return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      const next: ResolvedTheme = mql.matches ? THEME_DARK_CLASS : THEME_LIGHT_CLASS;
      setResolvedTheme(next);
      applyTheme(next);
    };
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, [theme]);

  // Sync preference across tabs.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const stored = readStoredTheme();
      setThemeState(stored);
      const next = stored === 'system' ? getSystemTheme() : stored;
      setResolvedTheme(next);
      applyTheme(next);
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, []);

  const setTheme = useCallback(
    (raw: string) => {
      if (typeof window === 'undefined') return;
      const next: Theme = raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';

      // Briefly disable CSS transitions while toggling to avoid flicker.
      let cleanupTransitions: (() => void) | null = null;
      if (disableTransitionOnChange) {
        const style = document.createElement('style');
        style.appendChild(
          document.createTextNode(
            '*,*::before,*::after{transition:none!important;animation:none!important}'
          )
        );
        document.head.appendChild(style);
        cleanupTransitions = () => {
          // Force style flush then remove.
          window.getComputedStyle(document.body);
          document.head.removeChild(style);
        };
      }

      localStorageAdapter.set(THEME_STORAGE_KEY, next);
      setThemeState(next);
      const resolved: ResolvedTheme = next === 'system' ? getSystemTheme() : next;
      setResolvedTheme(resolved);
      applyTheme(resolved);

      if (cleanupTransitions) {
        window.setTimeout(cleanupTransitions, 1);
      }
    },
    [disableTransitionOnChange]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Access the current theme and a setter, mirroring next-themes' `useTheme`.
 * Must be called inside a <ThemeProvider>.
 */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (ctx === null) {
    throw new Error('useTheme must be used within a <ThemeProvider>');
  }
  return ctx;
}
