'use client';

import { useSubmitError } from '@/_hooks/useSubmitError';
import { adminErrorMessage } from '@/app/admin/_lib/action-errors';

/**
 * Submit-error plumbing of the draft-then-publish admin editors (articles,
 * announcements): where each rejection lands, the four fields every one of
 * them shares, and the mapping from a failed save to the field the server
 * blamed.
 *
 * These forms are full-height editors, so a rejection rendered in a strip
 * under the top bar can sit a screen away from the input it names. Showing it
 * at that input and focusing it is `useSubmitError`'s job; this hook adds the
 * form-shaped half.
 *
 * `anchorIds` maps each field the server may name (`validate*Data`) to the DOM
 * id focus should land on. It must be a stable reference (a module-level
 * constant). A field outside it is reported form-wide rather than dropped.
 *
 * `beforeReport` runs with the field about to be reported, before the error is
 * rendered — for a form whose input is not mounted yet (a collapsed side
 * panel) and has to be revealed first, or the message would render into
 * nothing and vanish.
 */
export function usePublishableFormErrors({
  anchorIds,
  beforeReport,
}: {
  anchorIds: Readonly<Record<string, string>>;
  beforeReport?: (field: string) => void;
}) {
  const submitError = useSubmitError<string>((field) => anchorIds[field] ?? null);

  function reportSaveError(result: { error: string; field?: string }) {
    const field = result.field && anchorIds[result.field] ? result.field : null;
    if (field) beforeReport?.(field);
    submitError.report(field, adminErrorMessage(result.error));
  }

  return {
    submitError,
    slugError: submitError.messageFor('slug'),
    titleError: submitError.messageFor('title'),
    localeError: submitError.messageFor('locale'),
    contentError: submitError.messageFor('content'),
    reportSaveError,
  };
}
