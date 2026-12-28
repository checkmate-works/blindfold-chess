import type { MobilePositionDraftSaveResponse } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonObject,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import {
  deletePositionDraftForUser,
  getPositionDraftForUser,
  savePositionDraftForUser,
} from '@/lib/position-drafts/store';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import {
  draftConflictResponse,
  draftErrorResponse,
  toMobilePositionDraft,
} from '../_lib/draft-responses';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/**
 * One of the signed-in member's drafts (`MobilePositionDraft`). Another
 * member's draft and an id that is not a UUID answer 404 like a missing one,
 * so the route never reveals that someone else's draft exists.
 *
 * A draft the server cannot read is still answered, with the stored payload
 * and `references: null`, not 404: an older app then shows it as a draft it
 * cannot open instead of losing track of it.
 */
export async function GET(request: Request, { params }: Params) {
  return withMobileErrors('position-drafts/[id]', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const row = await getPositionDraftForUser(auth.user.id, id);
    if (!row) return mobileError('notFound', 404);
    return mobileJson(await toMobilePositionDraft(auth.user.id, row));
  });
}

/**
 * Saves `{ baseRevision, payload }` over the draft. `baseRevision` is the
 * revision the app's edit started from; when the draft has been saved since
 * (from another device), nothing is written and the answer is 409
 * `draftConflict` with the current draft, so the member chooses which version
 * to keep rather than one device silently overwriting the other. 409
 * `draftNewerVersion` refuses to overwrite a draft a newer app wrote.
 */
export async function PUT(request: Request, { params }: Params) {
  return withMobileErrors('position-drafts/[id]', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.savePositionDraft,
    });
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const body = await readJsonObject<'baseRevision' | 'payload'>(request);
    const result = await savePositionDraftForUser(auth.user.id, id, {
      baseRevision: body?.baseRevision,
      payload: body?.payload,
    });
    if (!result.ok) {
      return result.error === 'draftConflict'
        ? draftConflictResponse(auth.user.id, result.current)
        : draftErrorResponse(result.error);
    }
    return mobileJson({
      id,
      revision: result.revision,
      updatedAt: result.updatedAt.toISOString(),
    } satisfies MobilePositionDraftSaveResponse);
  });
}

/**
 * Discards the draft: `{ success: true }`, or 404 when it is not the member's.
 * With `?revision=<n>` only a draft still at that revision, and 404 otherwise.
 */
export async function DELETE(request: Request, { params }: Params) {
  return withMobileErrors('position-drafts/[id]', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.deletePositionDraft,
    });
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const revision = new URL(request.url).searchParams.get('revision');
    const result = await deletePositionDraftForUser(
      auth.user.id,
      id,
      revision === null ? undefined : Number(revision)
    );
    if (!result.ok) return draftErrorResponse(result.error);
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
