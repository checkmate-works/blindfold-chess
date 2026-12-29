/**
 * Report (通報, `/report?type=…&id=…&next=…`)
 *
 * @description
 * Lets a registered member report a post or reply, a shared-game comment, a
 * profile, a chunk (型) or a position to the moderators.
 *
 * Reporting is a page reached by a link, not a modal, the same shape as the
 * block confirmation page (`/u/[username]/block`). A link can sit anywhere —
 * in a Server Component, in an `ActionsMenu`'s plain `items`, on a static
 * page — without each card holding modal state, and a signed-out visitor can
 * be sent to sign in and brought straight back here.
 *
 * Only signed-in members can report; a signed-out visitor is redirected to
 * sign in, and the contact page remains for anyone without an account. An
 * anonymous report could only be limited per IP address, which is too weak
 * against someone filing reports in bulk.
 *
 * @flow
 * 1. Not signed in → sign-in, returning here. Banned → `/banned`.
 * 2. `type` / `id` malformed → 404. `next` is validated (`resolveReturnPath`)
 *    and replaced by the locale home when it fails; the raw value is never
 *    linked to.
 * 3. No profile yet → a prompt to finish registration, no form.
 * 4. The target as this viewer can see it now (`loadReportTarget` with the
 *    viewer's id — never the admin reader): missing, deleted or hidden from
 *    the viewer → "unavailable"; the viewer's own → "own content". Neither
 *    shows an excerpt or the form.
 * 5. Otherwise the target's kind, an excerpt of its snapshot and the form.
 *
 * Dynamic on purpose (per-viewer); it must not gain `generateStaticParams`
 * or `revalidate`, since it reads the session.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { getAuthenticatedUser, userHasProfile } from '@/lib/auth';
import { resolveReturnPath } from '@/lib/auth-return-path';
import { isUserBanned } from '@/lib/moderation/ban';
import { hasBlocked } from '@/lib/moderation/block';
import { loadReportTarget } from '@/lib/moderation/reports/targets';
import type { ReportSnapshot, ReportTargetType } from '@/lib/moderation/reports/types';
import { isReportTargetType } from '@/lib/moderation/reports/types';
import { isValidUUID } from '@/lib/validations/uuid';

import { PageLayout } from '@/app/[locale]/_components';
import { resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ReportForm } from './_components/ReportForm';
import type { ReportFormLabels } from './_components/ReportForm';

export const dynamic = 'force-dynamic';

/** How much of the reported text the page quotes back to the reporter. */
const EXCERPT_LENGTH = 200;

type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function excerpt(snapshot: ReportSnapshot): { title: string | null; body: string | null } {
  const body = snapshot.body?.trim() || null;
  return {
    title: snapshot.title?.trim() || null,
    body: body && body.length > EXCERPT_LENGTH ? `${body.slice(0, EXCERPT_LENGTH)}…` : body,
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'report' });
  return {
    title: resolveTitle(t('title'), locale),
    robots: { index: false, follow: false },
  };
}

export default async function ReportPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const query = await searchParams;

  const user = await getAuthenticatedUser();
  if (await isUserBanned(user.id)) {
    redirect(`/${locale}/banned`);
  }

  const type = single(query.type);
  const id = single(query.id);
  if (!isReportTargetType(type) || !id || !isValidUUID(id)) {
    notFound();
  }
  const returnPath = resolveReturnPath(single(query.next)) ?? `/${locale}`;

  const t = await getTranslations({ locale, namespace: 'report' });

  const renderMessage = (message: string, link?: { href: string; label: string }) => (
    <PageLayout title={t('title')} locale={locale}>
      <div className="space-y-4">
        <p className="text-foreground">{message}</p>
        {link ? (
          <Link href={link.href} className="inline-block font-medium text-primary underline">
            {link.label}
          </Link>
        ) : (
          <Link href={returnPath} className="inline-block text-sm text-primary underline">
            {t('success.back')}
          </Link>
        )}
      </div>
    </PageLayout>
  );

  if (!(await userHasProfile(user.id))) {
    return renderMessage(t('profileRequired'), {
      href: `/${locale}/mypage/setup-username`,
      label: t('profileRequiredLink'),
    });
  }

  const target = await loadReportTarget(type, id, user.id);
  if (!target) return renderMessage(t('unavailable'));
  if (target.authorId === user.id) return renderMessage(t('ownContent'));

  const canOfferBlock =
    target.authorId !== null &&
    target.authorUsername !== null &&
    !(await hasBlocked(user.id, target.authorId));
  const preview = excerpt(target.snapshot);

  const targetLabels: Record<ReportTargetType, string> = {
    topic_post: t('targetLabel.topic_post'),
    game_comment: t('targetLabel.game_comment'),
    user: t('targetLabel.user'),
    chunk: t('targetLabel.chunk'),
    position: t('targetLabel.position'),
    game: t('targetLabel.game'),
    article: t('targetLabel.article'),
    chunk_edit_request: t('targetLabel.chunk_edit_request'),
    position_edit_request: t('targetLabel.position_edit_request'),
  };

  const labels: ReportFormLabels = {
    reasonLegend: t('reasonLegend'),
    reasons: {
      spam: t('reasons.spam'),
      harassment: t('reasons.harassment'),
      hate: t('reasons.hate'),
      sexual: t('reasons.sexual'),
      violence: t('reasons.violence'),
      privacy: t('reasons.privacy'),
      other: t('reasons.other'),
    },
    detailsLabel: t('detailsLabel'),
    detailsPlaceholder: t('detailsPlaceholder'),
    submit: t('submit'),
    submitting: t('submitting'),
    cancel: t('cancel'),
    success: {
      title: t('success.title'),
      body: t('success.body'),
      hiddenNote: t('success.hiddenNote'),
      blockPrompt: canOfferBlock
        ? t('success.blockPrompt', { username: target.authorUsername ?? '' })
        : null,
      blockLink: t('success.blockLink'),
      back: t('success.back'),
    },
    errors: {
      detailsRequired: t('errors.detailsRequired'),
      detailsTooLong: t('errors.detailsTooLong'),
      rateLimited: t('errors.rateLimited'),
      targetNotFound: t('errors.targetNotFound'),
      cannotReportOwnContent: t('errors.cannotReportOwnContent'),
      generic: t('errors.generic'),
    },
  };

  return (
    <PageLayout title={t('title')} locale={locale}>
      <div className="space-y-6">
        <p className="text-sm text-muted-foreground">{t('description')}</p>
        <section className="rounded-lg border border-border bg-muted/40 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {targetLabels[type]}
          </p>
          {preview.title && (
            <p className="mt-1 font-semibold text-foreground break-words">{preview.title}</p>
          )}
          <p className="mt-1 text-sm text-foreground whitespace-pre-wrap break-words">
            {preview.body ?? (preview.title ? null : t('preview.empty'))}
          </p>
        </section>
        <ReportForm
          locale={locale}
          targetType={type}
          targetId={id}
          returnPath={returnPath}
          blockHref={
            canOfferBlock && target.authorUsername
              ? `/${locale}/u/${encodeURIComponent(target.authorUsername)}/block`
              : null
          }
          labels={labels}
        />
      </div>
    </PageLayout>
  );
}
