import type {
  MobilePositionDraftListResponse,
  MobilePositionDraftSaveResponse,
} from '@blindfold-chess/features/mobile-api';
import { POSITION_DRAFTS_MAX_PER_USER } from '@blindfold-chess/features/position-draft';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileJson,
  mobilePreflight,
  readJsonObject,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { createPositionDraftForUser, listPositionDraftsForUser } from '@/lib/position-drafts/store';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { draftErrorResponse } from './_lib/draft-responses';

export const dynamic = 'force-dynamic';

/**
 * The signed-in member's position drafts as list rows (no payloads), most
 * recently edited first, with the per-member cap so the app can say when the
 * list is full. A draft the server cannot read is listed too, flagged
 * unreadable, so the member never loses sight of it.
 */
export async function GET(request: Request) {
  return withMobileErrors('position-drafts', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const drafts = await listPositionDraftsForUser(auth.user.id);
    return mobileJson({
      drafts,
      limit: POSITION_DRAFTS_MAX_PER_USER,
    } satisfies MobilePositionDraftListResponse);
  });
}

/**
 * Starts a draft from `{ id, kind, payload }` and answers 201 with its id and
 * first revision. A draft the app has already created under that `id`, without
 * hearing the answer, is 409 `draftExists`; older app versions send no `id`. The body is checked by the store, not here, so the web and
 * the app refuse the same drafts: 400 `draftInvalid` /
 * `draftVersionUnsupported`, 413 `draftTooLarge`, 409 `draftLimitReached`,
 * 403 `profileRequired`.
 */
export async function POST(request: Request) {
  return withMobileErrors('position-drafts', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.createPositionDraft,
    });
    if (!auth.ok) return auth.response;
    const body = await readJsonObject<'id' | 'kind' | 'payload'>(request);
    const result = await createPositionDraftForUser(auth.user.id, {
      id: body?.id,
      kind: body?.kind,
      payload: body?.payload,
    });
    if (!result.ok) return draftErrorResponse(result.error);
    const { draft } = result;
    return mobileJson(
      {
        id: draft.id,
        revision: draft.revision,
        updatedAt: draft.updatedAt.toISOString(),
      } satisfies MobilePositionDraftSaveResponse,
      { status: 201 }
    );
  });
}

export const OPTIONS = mobilePreflight;
