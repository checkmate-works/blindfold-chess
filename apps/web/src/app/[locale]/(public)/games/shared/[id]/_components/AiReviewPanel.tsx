'use client';

import { useMemo, useState } from 'react';

import { LOCALE_LABELS } from '@/i18n/locale-labels';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { AiReview } from '@/lib/ai-review/types';
import { MOVE_JUDGMENTS } from '@/lib/games/analysis/types';
import type { MoveJudgment } from '@/lib/games/analysis/types';
import { MoveJudgmentBadge } from '@/lib/games/evaluation';

import type { Locale } from '@/app/[locale]/_lib/types';

import { ReviewMomentCard } from './ReviewMomentCard';

type Props = {
  /** The page's language, to decide whether the review needs labelling. */
  locale: Locale;
  /**
   * The game's stored review. Reviews are no longer generated, so this panel
   * only ever renders one that already exists — the page mounts it only when
   * there is one (see `SharedGameDetailView`).
   */
  review: AiReview;
  /**
   * Jump the replay board to the position after the given ply — the board that
   * carries both that move's grade badge and the engine arrow for what the
   * review would have played instead.
   */
  onJumpToPly: (ply: number) => void;
};

/**
 * The AI Review tab body: renders a stored review. Read-only — generating new
 * reviews has been retired; the reviews already written stay published.
 *
 * Review prose is ALWAYS rendered as plain text nodes — never markdown,
 * never HTML — so nothing an LLM emits can become markup. The numbers and
 * moves beside the prose come from `review.moments` (server-derived engine
 * facts), joined by ply; see `@/lib/ai-review/types` for the split.
 */
export function AiReviewPanel({ locale, review, onJumpToPly }: Props) {
  const t = useTranslations('sharedGames');
  const momentsByPly = useMemo(
    () => new Map(review.moments.map((m) => [m.ply, m])),
    [review.moments]
  );

  // One row per LLM comment joined to its engine moment. A comment whose
  // moment is missing is dropped — the numbers are the authority, and prose
  // about a moment that isn't there has nothing to anchor to.
  const momentRows = useMemo(
    () =>
      review.content.momentComments.flatMap((comment) => {
        const moment = momentsByPly.get(comment.ply);
        return moment ? [{ comment, moment }] : [];
      }),
    [review.content.momentComments, momentsByPly]
  );

  // Grades that actually occur, in severity order, with their counts — the
  // filter offers exactly what there is to filter, never an empty bucket.
  const gradeCounts = useMemo(() => {
    const counts = new Map<MoveJudgment, number>();
    for (const { moment } of momentRows) {
      counts.set(moment.judgment, (counts.get(moment.judgment) ?? 0) + 1);
    }
    return MOVE_JUDGMENTS.flatMap((judgment) => {
      const count = counts.get(judgment);
      return count === undefined ? [] : [{ judgment, count }];
    });
  }, [momentRows]);

  // Excluded rather than included, so the default (an empty set) means "show
  // everything" without having to be recomputed when the review changes.
  const [excluded, setExcluded] = useState<ReadonlySet<MoveJudgment>>(() => new Set());
  const toggleGrade = (judgment: MoveJudgment) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(judgment)) next.add(judgment);
      return next;
    });
  const visibleRows = momentRows.filter(({ moment }) => !excluded.has(moment.judgment));

  // A single-grade review has nothing to separate, so the filter row would be
  // a control that can only hide the whole list.
  const showGradeFilter = gradeCounts.length > 1;

  // A game has one review, in the language its author chose — so a viewer
  // reading in another language gets it anyway, and is told which it is.
  const reviewLanguage =
    review.locale === locale
      ? null
      : // A row written before a locale was retired would have no label; show
        // the raw tag rather than "undefined".
        (LOCALE_LABELS[review.locale as Locale] ?? review.locale);

  return (
    <div className="space-y-6">
      {reviewLanguage && (
        <p className="text-xs text-muted-foreground">
          {t('aiReview.languageNote', { language: reviewLanguage })}
        </p>
      )}

      <ProseList title={t('aiReview.sections.summary')} items={review.content.summary} />

      {momentRows.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-foreground">
            {t('aiReview.sections.keyMoments')}
          </h3>

          {/* Grade filter — the notation IS the control, so each chip is the
              board's own badge plus how many moves earned it. */}
          {showGradeFilter && (
            <div
              role="group"
              aria-label={t('aiReview.gradeFilterLabel')}
              className="flex flex-wrap gap-2"
            >
              {gradeCounts.map(({ judgment, count }) => {
                // sharedGames.aiReview.judgments.<MoveJudgment>: sharedGames.aiReview.judgments.best, sharedGames.aiReview.judgments.good, sharedGames.aiReview.judgments.inaccuracy, sharedGames.aiReview.judgments.mistake, sharedGames.aiReview.judgments.blunder (MOVE_JUDGMENTS)
                const label = t(`aiReview.judgments.${judgment}`);
                const active = !excluded.has(judgment);
                return (
                  <button
                    key={judgment}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleGrade(judgment)}
                    title={label}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                      active
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border text-muted-foreground opacity-50 hover:opacity-80'
                    }`}
                  >
                    <MoveJudgmentBadge judgment={judgment} size="sm" />
                    <span className="sr-only">{label}</span>
                    <span className="font-mono">{count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {visibleRows.length === 0 && (
            <p className="text-sm text-muted-foreground">{t('aiReview.noMomentsForGrades')}</p>
          )}

          {visibleRows.map(({ comment, moment }) => (
            <ReviewMomentCard
              key={comment.ply}
              moment={moment}
              comment={comment}
              onJumpToPly={onJumpToPly}
            />
          ))}
        </section>
      )}

      <ProseList title={t('aiReview.sections.strengths')} items={review.content.strengths} />
      <ProseList title={t('aiReview.sections.weaknesses')} items={review.content.weaknesses} />
      <ProseList title={t('aiReview.sections.advice')} items={review.content.advice} />

      {/* Footnote, not a header: the reader came here for the coaching, and a
          provenance caveat above it just delays what they opened the tab for. */}
      <p className="border-t border-border pt-4 text-xs text-muted-foreground">
        {t('aiReview.disclaimer', { model: review.model })}
      </p>
    </div>
  );
}

function ProseList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <ul className="list-disc space-y-1 pl-5">
        {items.map((item, i) => (
          <li key={i} className="text-sm text-foreground">
            {item}
          </li>
        ))}
      </ul>
    </section>
  );
}
