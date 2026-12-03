/**
 * Admin Position Memory Problems (管理画面 ポジションの記憶問題管理, `/admin/positions/memory`)
 *
 * @description
 * Paginated table of position-memory problems with a featured toggle per
 * row: the featured ones are the only user-made problems the mobile app
 * lists.
 */
import { requireAdminPage } from '@/app/admin/_lib/auth';

import { listFeaturedMemoryPositionIds } from '@/lib/positions/queries';

import { FeaturePositionToggle } from '../_components/FeaturePositionToggle';
import { PositionsListPage } from '../_components/PositionsListPage';
import { setMemoryPositionFeatured } from './_actions/setMemoryPositionFeatured';
import { DeletePositionButton } from './_components/DeletePositionButton';

export default async function AdminPositionMemoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const featuredIds = await listFeaturedMemoryPositionIds();

  return (
    <PositionsListPage
      type="memory"
      title="Position Memory"
      publicPathPrefix="/en/practice/position-memory"
      DeleteButton={DeletePositionButton}
      renderRowAction={(position) => (
        <FeaturePositionToggle
          id={position.id}
          featured={featuredIds.has(position.id)}
          setFeatured={setMemoryPositionFeatured}
        />
      )}
      searchParams={searchParams}
    />
  );
}
