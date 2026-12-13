'use client';

import { useEffect, useId, useState } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { SUPPORTER_BADGE_SHAPES, SupporterBadgeIcon } from '@blindfold-chess/icons';
import type { SupporterBadgeShape } from '@blindfold-chess/icons';
import { DEFAULT_SUPPORTER_BADGE_COLOR, SUPPORTER_BADGE_COLORS } from '@blindfold-chess/ui';
import type { SupporterBadgeColor } from '@blindfold-chess/ui';

import { captureError } from '@/lib/sentry/capture-error';
import type { SupporterBadge } from '@/lib/users/supporter-badge';

import { SUPPORTER_BADGE_COLOR_CLASSES } from '@/app/[locale]/_components/SupporterBadge';
import { useAuth } from '@/app/[locale]/_contexts/AuthContext';
import { useToast } from '@/app/[locale]/_contexts/ToastContext';

import { getCurrentUserSupportStatus } from '../_actions/getCurrentUserSupportStatus';
import { updateSupporterBadge } from '../_actions/updateSupporterBadge';

type Status =
  | { kind: 'loading' }
  /** Anonymous, or signed in but has not supported yet. */
  | { kind: 'locked' }
  | { kind: 'eligible'; saved: SupporterBadge | null };

type SaveState = 'idle' | 'saving' | 'error';

/** Shared look of a selectable tile; the radio is visually hidden inside its label. */
const TILE_CLASS =
  'flex items-center justify-center rounded-lg border border-border transition-colors hover:bg-muted peer-checked:border-primary peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2';

/**
 * Supporter badge picker (サポーターバッジの選択), on the support page.
 *
 * A member who has supported the site (monthly or once) chooses a badge to
 * wear beside their display name: any shape in any colour, picked as two
 * independent radio groups, with a live preview of their name wearing it.
 * Saving writes both; "Remove" takes the badge off. Nothing else changes
 * with it: the badge is a thank-you, not a feature. A completed save is
 * confirmed by a toast; only a failure stays as text under the buttons, so
 * it is still there to read when the member looks back.
 *
 * The page is prerendered, so this starts as the locked view (the shapes
 * shown greyed, with a line saying who can choose one) and switches to the
 * picker after hydration once a Server Action reports the viewer has
 * supported. A shape is drawn in the colour being chosen, so both choices
 * are seen together; each tile and swatch has an accessible name, since the
 * drawing and the colour alone do not say what they are.
 */
export function SupporterBadgePicker() {
  const t = useTranslations('support');
  const { user, isLoading: authLoading, profile } = useAuth();
  const { showToast } = useToast();
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [shape, setShape] = useState<SupporterBadgeShape>(SUPPORTER_BADGE_SHAPES[0]);
  const [color, setColor] = useState<SupporterBadgeColor>(DEFAULT_SUPPORTER_BADGE_COLOR);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const headingId = useId();

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    getCurrentUserSupportStatus()
      .then(({ hasSupported, badge }) => {
        if (cancelled) return;
        if (!hasSupported) {
          setStatus({ kind: 'locked' });
          return;
        }
        setStatus({ kind: 'eligible', saved: badge });
        if (badge) {
          setShape(badge.shape);
          setColor(badge.color);
        }
      })
      .catch(() => {
        // Non-load-bearing: on failure the locked view stays, and the save
        // action checks eligibility itself.
        if (!cancelled) setStatus({ kind: 'locked' });
      });
    return () => {
      cancelled = true;
    };
  }, [user, authLoading]);

  // A signed-out viewer is locked whatever an earlier fetch said.
  const eligible = !!user && status.kind === 'eligible';
  const saved = eligible && status.kind === 'eligible' ? status.saved : null;
  const isUnchanged = saved !== null && saved.shape === shape && saved.color === color;

  async function save(next: SupporterBadge | null) {
    setSaveState('saving');
    try {
      const result = await updateSupporterBadge(next);
      if ('error' in result) {
        setSaveState('error');
        return;
      }
      setStatus({ kind: 'eligible', saved: next });
      setSaveState('idle');
      showToast(next ? t('badge.saved') : t('badge.removed'), 'success');
    } catch (error) {
      setSaveState('error');
      captureError(error, '[SupporterBadgePicker] saving the badge failed');
    }
  }

  const previewName = profile?.displayName || user?.email?.split('@')[0] || t('badge.previewName');

  return (
    <section aria-labelledby={headingId} className="rounded-xl border border-border bg-card p-6">
      <h2 id={headingId} className="text-lg font-semibold">
        {t('badge.heading')}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {eligible ? t('badge.descriptionEligible') : t('badge.descriptionLocked')}
      </p>

      {/* Live preview: the viewer's name wearing the badge being chosen. */}
      <div
        className="mt-4 flex items-center justify-center gap-1.5 rounded-lg bg-muted px-4 py-3"
        aria-hidden
      >
        <span className="font-medium text-foreground">{previewName}</span>
        <SupporterBadgeIcon
          shape={shape}
          size={16}
          className={eligible ? SUPPORTER_BADGE_COLOR_CLASSES[color] : 'text-muted-foreground'}
        />
      </div>

      <fieldset className="mt-5" disabled={!eligible}>
        <legend className="text-sm font-medium text-foreground">{t('badge.shapeLegend')}</legend>
        <div className="mt-2 grid grid-cols-6 gap-2">
          {SUPPORTER_BADGE_SHAPES.map((option) => (
            <label key={option} className={eligible ? 'block cursor-pointer' : 'block'}>
              <input
                type="radio"
                name="supporter-badge-shape"
                value={option}
                checked={shape === option}
                onChange={() => {
                  setShape(option);
                  setSaveState('idle');
                }}
                className="peer sr-only"
                aria-label={t(`badge.shapes.${option}`)}
              />
              <span className={`${TILE_CLASS} aspect-square`}>
                <SupporterBadgeIcon
                  shape={option}
                  size={24}
                  className={
                    eligible ? SUPPORTER_BADGE_COLOR_CLASSES[color] : 'text-muted-foreground'
                  }
                />
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-5" disabled={!eligible}>
        <legend className="text-sm font-medium text-foreground">{t('badge.colorLegend')}</legend>
        <div className="mt-2 grid grid-cols-8 gap-2">
          {SUPPORTER_BADGE_COLORS.map((option) => (
            <label key={option} className={eligible ? 'block cursor-pointer' : 'block'}>
              <input
                type="radio"
                name="supporter-badge-color"
                value={option}
                checked={color === option}
                onChange={() => {
                  setColor(option);
                  setSaveState('idle');
                }}
                className="peer sr-only"
                aria-label={t(`badge.colors.${option}`)}
              />
              <span className={`${TILE_CLASS} aspect-square`}>
                <span
                  className={`h-5 w-5 rounded-full bg-current ${
                    eligible ? SUPPORTER_BADGE_COLOR_CLASSES[option] : 'text-muted-foreground'
                  }`}
                />
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {eligible && (
        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={() => save({ shape, color })}
            disabled={saveState === 'saving' || isUnchanged}
            className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-60"
          >
            {saved ? t('badge.update') : t('badge.wear')}
          </button>
          {saved && (
            <button
              type="button"
              onClick={() => save(null)}
              disabled={saveState === 'saving'}
              className="w-full rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-60"
            >
              {t('badge.remove')}
            </button>
          )}
          {saveState === 'error' && (
            <p role="alert" className="text-sm text-destructive">
              {t('badge.error')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
