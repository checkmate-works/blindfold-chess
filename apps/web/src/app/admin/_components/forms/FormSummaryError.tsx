'use client';

import type { useSubmitError } from '@/_hooks/useSubmitError';

type Props = {
  submitError: Pick<ReturnType<typeof useSubmitError>, 'formMessage' | 'summaryRef'>;
};

/**
 * The form-level message of an admin form: only what no input owns (a failed
 * auth check, a duplicate slug and locale, an unexpected server error). A
 * field's own rejection shows at that field. Focusable, because
 * `useSubmitError` moves the focus here when such an error arrives.
 */
export function FormSummaryError({ submitError }: Props) {
  if (!submitError.formMessage) return null;
  return (
    <p ref={submitError.summaryRef} tabIndex={-1} role="alert" className="text-destructive text-sm">
      {submitError.formMessage}
    </p>
  );
}
