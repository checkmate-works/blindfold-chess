import { notFound } from 'next/navigation';

import { getOptionalUser } from '@/lib/auth';
import { getRepertoireForViewer } from '@/lib/repertoires/queries';

/**
 * The repertoire behind a page only its owner may open. Anyone else gets the
 * same 404 as for an id that does not exist, so the page is not revealed.
 */
export async function loadOwnedRepertoire(id: string) {
  const user = await getOptionalUser();
  const data = await getRepertoireForViewer(id, user?.id ?? null);
  if (!data || !data.isOwner) notFound();
  return data;
}
