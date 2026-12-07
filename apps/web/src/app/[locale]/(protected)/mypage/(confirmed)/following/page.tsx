/**
 * Following (フォロー中, `/mypage/following`)
 *
 * @description
 * Paginated list of the users the signed-in user follows, with an unfollow action on each row.
 */
import { getTranslations } from 'next-intl/server';

import { and, count, desc, eq } from 'drizzle-orm';
import { createSearchParamsCache, parseAsInteger } from 'nuqs/server';

import { getAuthenticatedUser } from '@/lib/auth';
import { AUTHOR_PROFILE_COLUMNS, db, profiles, userFollows } from '@/lib/db';
import { profilePresentable } from '@/lib/db/profile-not-deleted';
import { buildPageHref, resolvePagination } from '@/lib/pagination';

import { PageLayout } from '@/app/[locale]/_components';
import { PaginationNav } from '@/app/[locale]/_components/PaginationNav';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocaleSearchPageProps } from '@/app/[locale]/_lib/types';

import { FollowingList } from './_components/FollowingList';

const PAGE_SIZE = 10;

const searchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
});

type Props = LocaleSearchPageProps;

export function generateMetadata({ params }: Props) {
  return createPageMetadata({
    params,
    namespace: 'metadata.mypageFollowing',
    path: 'mypage/following',
    noIndex: true,
  });
}

export default async function FollowingPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'MypageFollowing' });

  const user = await getAuthenticatedUser();

  const { page } = await searchParamsCache.parse(searchParams);

  const [countResult] = await db
    .select({ count: count() })
    .from(userFollows)
    .where(and(eq(userFollows.followerId, user.id), profilePresentable(userFollows.followingId)));

  const totalCount = countResult.count;
  const { currentPage, totalPages, offset } = resolvePagination(page, totalCount, PAGE_SIZE);

  const followingList = await db
    .select({
      ...AUTHOR_PROFILE_COLUMNS,
      id: profiles.id,
    })
    .from(userFollows)
    .innerJoin(profiles, eq(userFollows.followingId, profiles.id))
    // The filter is the helper rather than a condition on the joined row so
    // this list and the count above apply one predicate; mixing the two gives
    // a count that outruns its list and a pager offering a page with nothing on
    // it. The join stays only to project the profile columns. That it does not
    // narrow the result any further — the two questions differ on a follow whose
    // profile row is absent rather than hidden — is argued on
    // `profileNotDeleted`'s `@design` note, from the cascade pair on
    // `auth.users`. A private member is left out like a deleted one: listing
    // them would hand their username to everyone who follows them.
    .where(and(eq(userFollows.followerId, user.id), profilePresentable(userFollows.followingId)))
    .orderBy(desc(userFollows.createdAt))
    .limit(PAGE_SIZE)
    .offset(offset);

  const buildHref = buildPageHref(`/${locale}/mypage/following`);

  return (
    <PageLayout
      title={t('title')}
      locale={locale}
      breadcrumb={[{ label: t('breadcrumbMypage'), href: '/mypage' }, { label: t('title') }]}
    >
      <FollowingList initialList={followingList} locale={locale} />

      <PaginationNav
        currentPage={currentPage}
        totalPages={totalPages}
        buildHref={buildHref}
        locale={locale}
      />
    </PageLayout>
  );
}
