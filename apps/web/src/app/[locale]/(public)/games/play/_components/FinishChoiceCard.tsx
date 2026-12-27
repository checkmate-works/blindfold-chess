'use client';

import type { ReactNode } from 'react';

type Props = {
  /** `data-tour-id` so the help tour can point at this card. */
  tourId: string;
  icon: ReactNode;
  title: string;
  description: string;
  /** Invoked on click. Ignored while {@link comingSoon} is set. */
  onClick?: () => void;
  /** Render a "coming soon" overlay and disable the card. */
  comingSoon?: boolean;
  comingSoonLabel?: string;
  /**
   * Small overlay pinned to the card's top-right corner (e.g. a "published"
   * mark). Absolutely positioned, so it never shifts the card's content/shape.
   */
  badge?: ReactNode;
};

/**
 * A single choice on the game-finished modal, rendered as a card rather than a
 * plain button so each destination (result / game review / kata) reads as its
 * own thing with an icon + explanation. The help tour anchors to `tourId`.
 * On a phone it lies flat, icon beside the text: the cards stack there, and
 * upright ones would push the rest of the sheet out of view.
 * A `comingSoon` card is disabled and veiled by a labelled overlay.
 */
export function FinishChoiceCard({
  tourId,
  icon,
  title,
  description,
  onClick,
  comingSoon = false,
  comingSoonLabel,
  badge,
}: Props) {
  const disabled = comingSoon || !onClick;

  return (
    <button
      type="button"
      data-tour-id={tourId}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      aria-disabled={disabled}
      className="relative flex h-full w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-left transition-colors sm:flex-col sm:gap-2 sm:p-4 sm:text-center hover:bg-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed"
    >
      {badge && <span className="absolute right-2 top-2">{badge}</span>}

      <span className="shrink-0 text-2xl text-primary">{icon}</span>
      <span className="flex min-w-0 flex-col sm:items-center sm:gap-2">
        <span className="text-base font-semibold text-foreground">{title}</span>
        <span className="text-sm text-muted-foreground">{description}</span>
      </span>

      {comingSoon && (
        <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-background/70">
          <span className="text-xs font-medium text-muted-foreground">{comingSoonLabel}</span>
        </span>
      )}
    </button>
  );
}
