import type { MobileOwnArticleStatus } from '@blindfold-chess/features/mobile-api';

import { ARTICLE_STATUS_REMOVED } from '@/lib/articles/constants';

/** The three states a member article can be in, as the list and editor show them. */
export type MemberArticleStatus = MobileOwnArticleStatus;

/**
 * Narrow `articles.status` (a free `varchar`) to the states the member pages
 * handle. Anything that is neither published nor removed is shown as a draft:
 * it is not public, and the member can still edit it.
 */
export function toMemberArticleStatus(status: string): MemberArticleStatus {
  if (status === 'published') return 'published';
  if (status === ARTICLE_STATUS_REMOVED) return 'removed';
  return 'draft';
}
