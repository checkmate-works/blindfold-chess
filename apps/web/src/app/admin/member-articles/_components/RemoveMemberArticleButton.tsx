'use client';

import { useRouter } from 'next/navigation';

import { ReasonConfirmButton } from '@/app/admin/_components/ReasonConfirmButton';

import { removeMemberArticle } from '../_actions/removeMemberArticle';

/**
 * Takes one member article down after the admin names it and gives a reason.
 *
 * The modal restates the article's title and what taking it down does: it
 * disappears from the public site but is kept, so the author and the audit log
 * still have it. An empty reason is caught here; the action checks it again.
 *
 * On success the list is refreshed with `router.refresh()`, which drops this
 * button and shows the row as removed. The action does not revalidate the
 * admin path itself; the admin pages read their data per request.
 */
export function RemoveMemberArticleButton({
  articleId,
  labels,
}: {
  articleId: string;
  labels: {
    button: string;
    title: string;
    /** The article being taken down, e.g. its title. */
    target: string;
    /** What taking it down changes and what it keeps. */
    description: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    cancel: string;
    confirm: string;
    reasonRequired: string;
  };
}) {
  const router = useRouter();

  return (
    <ReasonConfirmButton
      reasonId={`remove-member-article-reason-${articleId}`}
      labels={labels}
      action={async (reason) => {
        const result = await removeMemberArticle(articleId, reason);
        if ('success' in result) router.refresh();
        return result;
      }}
    >
      <p className="text-sm font-medium mb-1">{labels.target}</p>
      <p className="text-sm text-muted-foreground mb-4">{labels.description}</p>
    </ReasonConfirmButton>
  );
}
