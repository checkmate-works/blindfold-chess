import { getTranslations } from 'next-intl/server';

import {
  type PositionDraftKind,
  type PositionDraftSummary,
  positionDraftOffer,
} from '@blindfold-chess/features/position-draft';
import { FaPlus, FaRegEdit, FaRegFileAlt } from 'react-icons/fa';

import { formatRelativeTime } from '@/app/[locale]/(public)/topics/_lib/relative-time';
import { ListIcon, ListRow, ListSection } from '@/app/[locale]/_components/AppList';
import { ListCreateChooser } from '@/app/[locale]/_components/ListCreateChooser';
import { ListCreateLink } from '@/app/[locale]/_components/ListCreateLink';

import { RefreshOnDraftChange } from './RefreshOnDraftChange';

/**
 * The way to write a problem, over a problem list: a link to the empty form,
 * or, for a member with drafts of this kind, a button that first offers to go
 * on with one. The app's lists ask the same (`CreateProblemButton`). On a
 * phone it is the app's floating "+", on a wider screen a small button beside
 * the list's heading (`LIST_CREATE_TRIGGER_CLASSES`, which says what the
 * parent has to be).
 *
 * @description
 * A member at the limit of drafts can still start a new problem, unlike in
 * the app: the app publishes the draft itself, while here a problem can be
 * published without ever becoming one. The editor says that there is no room
 * for a draft, and links to the list.
 */
export async function CreateProblemEntry({
  kind,
  basePath,
  namespace,
  drafts,
  locale,
  tourId,
}: {
  kind: PositionDraftKind;
  /** The list's path without the locale, e.g. `/practice/puzzle`. */
  basePath: string;
  /** The module's messages, which name the button (`list.createButton`). */
  namespace: string;
  /** The member's drafts of both kinds, newest first. */
  drafts: readonly PositionDraftSummary[];
  locale: string;
  /** The control's `data-tour-id`, for the page's help tour. */
  tourId: string;
}) {
  const [t, tDrafts, tList, tCommon] = await Promise.all([
    getTranslations({ locale, namespace }),
    getTranslations({ locale, namespace: 'practice.positionDrafts.chooser' }),
    getTranslations({ locale, namespace: 'MypageDrafts' }),
    getTranslations({ locale, namespace: 'Common' }),
  ]);
  const label = t('list.createButton');
  const offer = positionDraftOffer(drafts, kind);

  if (offer === null) {
    return (
      <>
        <RefreshOnDraftChange kind={kind} />
        <ListCreateLink
          href={`${basePath}/new`}
          locale={locale}
          label={label}
          text={tCommon('create')}
          tourId={tourId}
        />
      </>
    );
  }

  const { latest, hasMore } = offer;
  const newHref = `/${locale}${basePath}/new`;
  return (
    <>
      <RefreshOnDraftChange kind={kind} />
      <ListCreateChooser label={label} text={tCommon('create')} tourId={tourId}>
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
      </ListCreateChooser>
    </>
  );
}
