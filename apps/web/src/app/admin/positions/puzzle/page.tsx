/**
 * Admin Puzzles (管理画面 パズル管理, `/admin/positions/puzzle`)
 *
 * @description
 * Paginated table of puzzles with a featured toggle per row.
 */
import { requireAdminPage } from '@/app/admin/_lib/auth';

import { listFeaturedPuzzleIds } from '@/lib/positions/queries';

import { FeaturePositionToggle } from '../_components/FeaturePositionToggle';
import { PositionsListPage } from '../_components/PositionsListPage';
import { setPuzzleFeatured } from './_actions/setPuzzleFeatured';
import { DeletePuzzleButton } from './_components/DeletePuzzleButton';

export default async function AdminPositionPuzzlePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const featuredIds = await listFeaturedPuzzleIds();

  return (
    <PositionsListPage
      type="puzzle"
      title="Puzzle"
      publicPathPrefix="/en/practice/puzzle"
      DeleteButton={DeletePuzzleButton}
      renderRowAction={(position) => (
        <FeaturePositionToggle
          id={position.id}
          featured={featuredIds.has(position.id)}
          setFeatured={setPuzzleFeatured}
        />
      )}
      searchParams={searchParams}
    />
  );
}
