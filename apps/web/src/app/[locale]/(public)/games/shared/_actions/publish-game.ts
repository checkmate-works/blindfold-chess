'use server';

import { after } from 'next/server';

import { getOptionalUser, userHasProfile } from '@/lib/auth';
import { checkGameTextNow } from '@/lib/content/check-unchecked-game-texts';
import type { GrantedRank } from '@/lib/db/data/ranks';
import type { PublishGameInput } from '@/lib/games/publish-game-for-author';
import { publishGameForAuthor } from '@/lib/games/publish-game-for-author';
import { CURRENT_TERMS_VERSION, TERMS_VERSION_MISMATCH_ERROR } from '@/lib/legal/terms';
import { guardByIpRateLimit } from '@/lib/security/rate-limit-ip';
import { handleServerActionError } from '@/lib/server-action-error';

export type PublishGameActionInput = PublishGameInput & {
  /** The terms version an account-less author accepted on the form. */
  acceptedTermsVersion?: string;
};

export type PublishGameResponse =
  | { success: true; id: string; manageToken?: string; grantedRanks?: GrantedRank[] }
  | { success: false; error: string };

/**
 * Server Action: publish a blindfold game to the public catalog.
 *
 * Open to account-less authors (the many sign-in-free players), so it gates on
 * IP rate limit rather than requiring auth. A signed-in author owns the game
 * via `author_id`; an account-less author gets a manage token returned for
 * client-side storage (their only handle to later unpublish / delete / claim).
 *
 * This entry point resolves the author and the account-less author's terms
 * acceptance; everything else (ban, member terms, snapshot validation, the
 * block list, the write, notifications, ranks) is `publishGameForAuthor`,
 * which the mobile API calls too. Once the response is out, the new game's
 * title and description are sent to the text check.
 */
export async function publishGameAction(
  input: PublishGameActionInput
): Promise<PublishGameResponse> {
  try {
    const limited = await guardByIpRateLimit('publishGame');
    if (limited) {
      return { success: false, error: limited.error };
    }

    const user = await getOptionalUser();

    // A provisional author (signed in but no profile / username yet) is treated
    // as anonymous: publishing is open to account-less players anyway, and an
    // unprofiled author id would only render as "(deleted user)" on the shared
    // page. They get a manage token like any account-less author instead.
    const authorId = user && (await userHasProfile(user.id)) ? user.id : null;

    // Account-less authors explicitly accept the displayed terms version; the
    // private manage-token row records it with the publication.
    if (!authorId && input.acceptedTermsVersion !== CURRENT_TERMS_VERSION) {
      return { success: false, error: TERMS_VERSION_MISMATCH_ERROR };
    }

    const result = await publishGameForAuthor({
      authorId,
      acceptedTermsVersion: input.acceptedTermsVersion,
      input,
    });
    if (!result.ok) {
      return { success: false, error: result.error };
    }

    after(() => checkGameTextNow(result.id));
    return {
      success: true,
      id: result.id,
      manageToken: result.manageToken,
      ...(result.grantedRanks.length > 0 ? { grantedRanks: result.grantedRanks } : {}),
    };
  } catch (error) {
    return handleServerActionError(error, '[publishGameAction]');
  }
}
