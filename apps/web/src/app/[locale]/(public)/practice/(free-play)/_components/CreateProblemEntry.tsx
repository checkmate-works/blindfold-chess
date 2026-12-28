import { getTranslations } from 'next-intl/server';

import { Button } from '@/app/_components';
import { Link } from '@/i18n/routing';
import {
  type PositionDraftKind,
  type PositionDraftSummary,
  positionDraftOffer,
} from '@blindfold-chess/features/position-draft';
import { FaPlus, FaRegEdit, FaRegFileAlt } from 'react-icons/fa';

import { formatRelativeTime } from '@/app/[locale]/(public)/topics/_lib/relative-time';
import { ListIcon, ListRow, ListSection } from '@/app/[locale]/_components/AppList';

import { CreateProblemChooser } from './CreateProblemChooser';
import { RefreshOnDraftChange } from './RefreshOnDraftChange';

/**
 * The way to write a problem, over a problem list: a link to the empty form,
 * or, for a member with drafts of this kind, a button that first offers to go
 * on with one. The app's puzzle list asks the same (`CreatePuzzleButton`),
 * from a floating "+"; here the button keeps its place over the list, as on
 * the other lists of the web, where the bottom right corner of a phone is
 * already shared by the tab bar, the toasts and the consent banner.
 *
 * @description
 * A member at the limit of drafts can still start a new problem, unlike in
 * the app: the app saves a draft by itself from the first change and
 * publishes that draft, while here a problem is published without one, and
 * "Save draft" says what to do when there is no room.
 */
export async function CreateProblemEntry({
  kind,
  basePath,
  namespace,
  drafts,
  locale,
}: {
  kind: PositionDraftKind;
  /** The list's path without the locale, e.g. `/practice/puzzle`. */
  basePath: string;
  /** The module's messages, which name the button (`list.createButton`). */
  namespace: string;
  /** The member's drafts of both kinds, newest first. */
  drafts: readonly PositionDraftSummary[];
  locale: string;
}) {
  const [t, tDrafts, tList] = await Promise.all([
    getTranslations({ locale, namespace }),
    getTranslations({ locale, namespace: 'practice.positionDrafts.chooser' }),
    getTranslations({ locale, namespace: 'MypageDrafts' }),
  ]);
  const label = t('list.createButton');
  const offer = positionDraftOffer(drafts, kind);

  if (offer === null) {
    return (
      <>
        <RefreshOnDraftChange kind={kind} />
        <Link href={`${basePath}/new`} locale={locale}>
          <Button asChild variant="primary" size="lg" icon={<FaPlus />} fullWidth>
            {label}
          </Button>
        </Link>
      </>
    );
  }

  const { latest, hasMore } = offer;
  const newHref = `/${locale}${basePath}/new`;
  return (
    <>
      <RefreshOnDraftChange kind={kind} />
      <CreateProblemChooser label={label}>
        <ListSection>
          <ListRow
            href={newHref}
            leading={
              <ListIcon>
                <FaPlus className="size-3.5" />
              </ListIcon>
            }
            title={tDrafts('new')}
            subtitle={t('list.createDescription')}
            testId="create-problem-new"
          />
          {latest && (
            <ListRow
              href={`${newHref}?draft=${encodeURIComponent(latest.id)}`}
              leading={
                <ListIcon>
                  <FaRegEdit className="size-3.5" />
                </ListIcon>
              }
              title={tDrafts('continue')}
              subtitle={`${latest.title ?? tList('untitled')} · ${formatRelativeTime(
                new Date(latest.updatedAt),
                locale,
                t('justNow')
              )}`}
              testId="create-problem-continue"
            />
          )}
          {hasMore && (
            <ListRow
              href={`/${locale}/mypage/drafts`}
              leading={
                <ListIcon>
                  <FaRegFileAlt className="size-3.5" />
                </ListIcon>
              }
              title={tDrafts('all')}
              testId="create-problem-drafts"
            />
          )}
        </ListSection>
      </CreateProblemChooser>
    </>
  );
}
