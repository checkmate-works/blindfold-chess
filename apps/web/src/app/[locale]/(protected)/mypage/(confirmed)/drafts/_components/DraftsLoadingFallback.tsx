import { PagePanel, PageTitle, SectionTitle, Skeleton } from '@/app/[locale]/_components';

/**
 * `MypageDrafts.title` and `MypageDrafts.sectionTitle` per locale, duplicated
 * here on purpose: this fallback renders before `getTranslations` is
 * reachable (it is picked synchronously from the pathname), so it cannot look
 * the strings up from the message catalog. Keep in sync with `MypageDrafts`
 * in `src/messages/*.json`.
 */
const HEADINGS_BY_LOCALE: Record<string, { title: string; sectionTitle: string }> = {
  en: { title: 'Drafts', sectionTitle: 'Problems in progress' },
  ja: { title: '下書き', sectionTitle: '作成途中の問題' },
  es: { title: 'Borradores', sectionTitle: 'Problemas en curso' },
  'pt-BR': { title: 'Rascunhos', sectionTitle: 'Problemas em andamento' },
};

/**
 * One skeleton draft row, the shape of `DraftList`'s row: a bordered
 * `flex gap-3 p-3` box with a 64×64 board thumbnail, then the kind and
 * update time, the title and the "Continue" button, with the delete icon in
 * the top corner.
 */
function DraftRowSkeleton() {
  return (
    <div className="relative flex gap-3 rounded-md border border-border p-3">
      <Skeleton className="h-16 w-16 shrink-0 rounded-sm" />
      <div className="min-w-0 flex-1 space-y-1 pr-10">
        <Skeleton className="h-4 w-32 rounded-md" />
        <Skeleton className="h-6 w-1/2 rounded-md" />
        <div className="pt-1">
          <Skeleton className="h-11 w-28 rounded-md sm:h-9" />
        </div>
      </div>
      <Skeleton className="absolute right-3 top-3 h-6 w-6 rounded-md" />
    </div>
  );
}

type Props = {
  locale: string;
};

/**
 * Loading shell for `/mypage/drafts`, selected by `resolveLoadingFallback`
 * for both protected-area Suspense boundaries. It draws the page as it will
 * appear: the real title and section heading (they depend only on the
 * locale), a line for the description and count, and a few draft rows, so
 * the list replacing it does not move the page around.
 */
export function DraftsLoadingFallback({ locale }: Props) {
  const headings = HEADINGS_BY_LOCALE[locale] ?? HEADINGS_BY_LOCALE.en;

  return (
    <div className="space-y-8">
      <PageTitle>{headings.title}</PageTitle>
      <PagePanel>
        <div className="space-y-4">
          <SectionTitle>{headings.sectionTitle}</SectionTitle>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <Skeleton className="h-5 w-64 max-w-full rounded-md" />
            <Skeleton className="h-5 w-12 rounded-md" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <DraftRowSkeleton key={i} />
            ))}
          </div>
        </div>
      </PagePanel>
    </div>
  );
}
