'use client';

import { useId, useState, useTransition } from 'react';

import Link from 'next/link';

import { Button, FormErrorBanner, Textarea } from '@/app/_components';

import type { ReportReason, ReportTargetType } from '@/lib/moderation/reports/types';
import { REPORT_DETAILS_MAX_LENGTH, REPORT_REASONS } from '@/lib/moderation/reports/types';

import { useAuth } from '@/app/[locale]/_contexts/AuthContext';

import { submitReport } from '../_actions/submitReport';

/** Error codes the form has its own sentence for; anything else is `generic`. */
const KNOWN_ERRORS = [
  'detailsRequired',
  'detailsTooLong',
  'rateLimited',
  'targetNotFound',
  'cannotReportOwnContent',
] as const;
type KnownError = (typeof KNOWN_ERRORS)[number];

export type ReportFormLabels = {
  reasonLegend: string;
  reasons: Record<ReportReason, string>;
  detailsLabel: string;
  detailsPlaceholder: string;
  submit: string;
  submitting: string;
  cancel: string;
  success: {
    title: string;
    body: string;
    hiddenNote: string;
    /** Already interpolated with the author's username; null when there is nobody to block. */
    blockPrompt: string | null;
    blockLink: string;
    back: string;
  };
  errors: Record<KnownError | 'generic', string>;
};

type Props = {
  locale: string;
  targetType: ReportTargetType;
  targetId: string;
  /** Validated, locale-prefixed path that "cancel" and "back" return to. */
  returnPath: string;
  /**
   * Href of the author's block page, when the target has an author the
   * reporter has not blocked yet. Offered after a successful report.
   */
  blockHref: string | null;
  labels: ReportFormLabels;
};

/** Targets that `ReportedContentGate` collapses for the reporter while the report is open. */
const COLLAPSED_TARGET_TYPES: ReadonlySet<ReportTargetType> = new Set([
  'topic_post',
  'game_comment',
  'chunk_edit_request',
  'position_edit_request',
]);

function isKnownError(code: string): code is KnownError {
  return (KNOWN_ERRORS as readonly string[]).includes(code);
}

/**
 * The report form: one reason out of seven, optional details (required for
 * "other"), send or cancel. All copy arrives as props — the `report`
 * namespace is server-only. On success the form is replaced in place by the
 * confirmation, and the session is refreshed so the reported post or comment
 * collapses for this member on the next screen they see it on.
 */
export function ReportForm({ locale, targetType, targetId, returnPath, blockHref, labels }: Props) {
  const { refreshUser, reportedTargetKeys } = useAuth();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const detailsId = useId();
  const radioName = useId();

  if (done) {
    return (
      <div className="space-y-4" role="status">
        <h2 className="text-lg font-semibold text-foreground">{labels.success.title}</h2>
        <p className="text-foreground">{labels.success.body}</p>
        {COLLAPSED_TARGET_TYPES.has(targetType) &&
          reportedTargetKeys.has(`${targetType}:${targetId.toLowerCase()}`) && (
            <p className="text-sm text-muted-foreground">{labels.success.hiddenNote}</p>
          )}
        {blockHref && labels.success.blockPrompt && (
          <p className="text-sm text-foreground">
            {labels.success.blockPrompt}{' '}
            <Link href={blockHref} className="font-medium text-primary underline">
              {labels.success.blockLink}
            </Link>
          </p>
        )}
        <Link href={returnPath} className="inline-block text-sm font-medium text-primary underline">
          {labels.success.back}
        </Link>
      </div>
    );
  }

  const onSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reason) return;
    setError(null);
    startTransition(async () => {
      const result = await submitReport(locale, { targetType, targetId, reason, details });
      if ('error' in result) {
        setError(isKnownError(result.error) ? labels.errors[result.error] : labels.errors.generic);
        return;
      }
      setDone(true);
      await refreshUser();
    });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <FormErrorBanner message={error} />
      <fieldset>
        <legend className="text-sm font-medium text-foreground">{labels.reasonLegend}</legend>
        <div className="mt-2 space-y-2">
          {REPORT_REASONS.map((value) => (
            <label key={value} className="flex items-start gap-2 text-sm text-foreground">
              <input
                type="radio"
                name={radioName}
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
                required
                className="mt-1"
              />
              <span>{labels.reasons[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={detailsId} className="block text-sm font-medium text-foreground">
          {labels.detailsLabel}
        </label>
        <div className="mt-2">
          <Textarea
            id={detailsId}
            name="details"
            rows={5}
            maxLength={REPORT_DETAILS_MAX_LENGTH}
            showCount
            placeholder={labels.detailsPlaceholder}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            required={reason === 'other'}
          />
        </div>
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit" variant="destructive" disabled={!reason || pending} loading={pending}>
          {pending ? labels.submitting : labels.submit}
        </Button>
        <Link href={returnPath} className="text-sm text-muted-foreground underline">
          {labels.cancel}
        </Link>
      </div>
    </form>
  );
}
