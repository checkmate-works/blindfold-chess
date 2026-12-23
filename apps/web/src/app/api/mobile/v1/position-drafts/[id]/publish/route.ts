import type { MobilePositionDraftPublishResponse } from '@blindfold-chess/features/mobile-api';
import { isPositionDraftKind } from '@blindfold-chess/features/position-draft';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonObject,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { publishPositionDraftForUser } from '@/lib/position-drafts/publish';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { draftConflictResponse, draftErrorResponse } from '../../_lib/draft-responses';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/**
 * Publishes the draft as a new puzzle or position-memory problem from
 * `{ kind, baseRevision }` and answers 201 `{ positionId, kind }`.
 *
 * The content comes from the stored draft row, never from the request, and
 * the position is created and the draft deleted in one transaction that
 * matches the draft at `baseRevision`. Two devices, or a double tap,
 * publishing the same draft therefore create one position: the second
 * request finds the draft gone (404) or changed (409 `draftConflict` with the
 * current draft).
 *
 * `kind` picks the rate limit, the same one the web's direct create of that
 * kind spends, so publishing through a draft is no way around it. It is
 * checked before authenticating because the limit to charge depends on it.
 *
 * The profile and terms checks belong to the publish core shared with the
 * web, not to this route, so every entry point applies them; they answer 403
 * (`profileRequired`, the terms-acceptance error). An unreadable draft, tags
 * removed since the draft was loaded, an unusable fork source and the field
 * validation errors answer 422 with the error string as is.
 */
export async function POST(request: Request, { params }: Params) {
  return withMobileErrors('position-drafts/[id]/publish', async () => {
    const body = await readJsonObject<'kind' | 'baseRevision'>(request);
    const kind = body?.kind;
    if (!isPositionDraftKind(kind)) return mobileError('draftInvalid', 400);
    const auth = await authorizeMobileRequest(request, {
      rateLimit: kind === 'puzzle' ? RATE_LIMITS.createPuzzle : RATE_LIMITS.createPosition,
    });
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const result = await publishPositionDraftForUser(auth.user.id, id, {
      kind,
      baseRevision: body?.baseRevision,
    });
    if ('current' in result) return draftConflictResponse(auth.user.id, result.current);
    if ('error' in result) return draftErrorResponse(result.error);
    return mobileJson(
      { positionId: result.id, kind } satisfies MobilePositionDraftPublishResponse,
      {
        status: 201,
      }
    );
  });
}

export const OPTIONS = mobilePreflight;
