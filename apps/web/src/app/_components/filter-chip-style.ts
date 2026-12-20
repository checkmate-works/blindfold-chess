/**
 * The classes of one chip of {@link FilterChips} or {@link FilterChipLinks},
 * so the two draw alike. In a module of its own, without `'use client'`, so
 * a Server Component can call it: a function exported from a client module
 * reaches the server only as a reference.
 */
export function filterChipClassName(on: boolean): string {
  return `inline-flex h-9 min-w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-3.5 text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
    on
      ? 'border-primary bg-primary text-primary-foreground'
      : 'border-border bg-card text-muted-foreground hover:bg-muted'
  }`;
}

/** The row the chips sit in: one line that scrolls sideways once full. */
export const FILTER_CHIP_ROW_CLASS_NAME = 'flex gap-2 overflow-x-auto [scrollbar-width:none]';
