'use client';

import type { ReactNode } from 'react';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { UI_TIMEOUTS } from '@/app/[locale]/_constants/ui-timeouts';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export type ToastOptions = {
  /**
   * Locale-relative path. When set, the toast becomes tappable and navigates
   * here on click (then dismisses). A one-time discovery nudge, not a durable
   * nav.
   */
  href?: string;
  /**
   * How long the toast stays, when the default is too short: a message of
   * more than one sentence, or one the reader has to act on.
   */
  durationMs?: number;
};

export type Toast = {
  id: string;
  message: string;
  type: ToastType;
  href?: string;
  durationMs: number;
};

type ToastContextValue = {
  toasts: Toast[];
  showToast: (message: string, type?: ToastType, options?: ToastOptions) => void;
  hideToast: (id: string) => void;
};

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

/**
 * Monotonic id source.
 *
 * `Date.now()` used to fill this role and collided whenever two toasts were
 * raised in the same millisecond — the routine case when a single navigation
 * carried several toast params (the since-retired coin-reward toast travelled
 * beside its daily-cap warning), which the container consumed in one pass.
 * Two toasts sharing an id duplicate a React
 * key, and every removal path filters by id, so dismissing (or auto-hiding)
 * either one silently took the other's message down with it.
 *
 * Module scope, not a ref: ids must not repeat across provider instances
 * either, and a counter is enough — nothing persists a toast id.
 */
let nextToastId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timerIdsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Clean up all timers on unmount
  useEffect(() => {
    const timerIds = timerIdsRef.current;
    return () => {
      for (const timerId of timerIds.values()) {
        clearTimeout(timerId);
      }
      timerIds.clear();
    };
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = 'info', options?: ToastOptions) => {
      const id = (++nextToastId).toString();
      const newToast: Toast = {
        id,
        message,
        type,
        href: options?.href,
        durationMs: options?.durationMs ?? UI_TIMEOUTS.TOAST_DURATION,
      };

      setToasts((prev) => {
        const updated = [...prev, newToast];
        return updated;
      });

      const timerId = setTimeout(() => {
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
        timerIdsRef.current.delete(id);
      }, newToast.durationMs);
      timerIdsRef.current.set(id, timerId);
    },
    []
  );

  const hideToast = useCallback((id: string) => {
    const timerId = timerIdsRef.current.get(id);
    if (timerId) {
      clearTimeout(timerId);
      timerIdsRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const value = useMemo(() => ({ toasts, showToast, hideToast }), [toasts, showToast, hideToast]);

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
