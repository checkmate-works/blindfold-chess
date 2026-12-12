import type { ReportTargetType } from './types';

/**
 * Link to the report page for one target: `/{locale}/report?type=…&id=…&next=…`.
 *
 * Reporting is a page, not a modal, so the entry point is a plain link that
 * works in Server Components, in `ActionsMenu` items and on static pages, and
 * a signed-out visitor can be sent to sign in and brought back. `nextPath` is
 * where "cancel" and "back" return to; the page validates it before using it.
 */
export function buildReportHref(
  locale: string,
  targetType: ReportTargetType,
  targetId: string,
  nextPath: string
): string {
  const params = new URLSearchParams({ type: targetType, id: targetId, next: nextPath });
  return `/${locale}/report?${params.toString()}`;
}
