/**
 * Chunk Writes for the App (アプリからのチャンク作成・編集・公開・削除) —
 * what a member does to a chunk of their own from the app, and the chunk's
 * comment thread as the app writes to it. Each write is the web's own core
 * (`@/lib/chunks/user-chunk-mutations`) with the author taken from the
 * bearer token instead of the cookie session, so the rules are the web's to
 * the letter: a published chunk cannot be edited, publishing is one-way and
 * needs a description, a slug stays reserved for good, a deletion rejects
 * the pending edit requests.
 *
 * @design The board's arrows and circles are written only when sent
 * An edit that did not touch them leaves them out, and the core leaves a
 * column it is not given as it is, so the stored marks survive an edit by a
 * version of the app that cannot draw them. Sent, they replace the stored
 * ones whole. They belong to squares, not to pieces, so they stay when an
 * edit moves the pieces under them, as on the web.
 *
 * @design A chunk is named by its slug, and found only when it is the
 * member's own
 * The routes carry the slug the page was opened with. A chunk that is
 * missing, deleted or someone else's is `notFound` alike, so a write route
 * cannot tell a member that another member's hidden chunk exists.
 */
import { isPlainObject } from '@blindfold-chess/features/common';
import {
  CHUNK_DESCRIPTION_MAX_LENGTH,
  CHUNK_SLUG_MAX_LENGTH,
  CHUNK_SLUG_PATTERN,
  CHUNK_TITLE_MAX_LENGTH,
  type MobileChunkWriteRequest,
  type MobileChunkWritten,
} from '@blindfold-chess/features/mobile-api';
import 'server-only';

import { parseBoardAnnotations } from '@/lib/board-annotations/parse';
import type { BoardAnnotations } from '@/lib/board-annotations/types';
import {
  createChunkForUser,
  deleteChunkForUser,
  publishChunkForUser,
  updateChunkForUser,
} from '@/lib/chunks/user-chunk-mutations';
import {
  type ChunkFeedbackTopic,
  isChunkStatus,
  parseFeedbackTopics,
} from '@/lib/chunks/validation';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';

import { getChunkPostParams } from '@/app/[locale]/(public)/chunks/_lib/wrapper-config';

import { readShownChunk } from './chunks';
import { TERMS_REFUSAL } from './guard-refusals';
import type { MobileWritableTopic } from './topic-comment-write';

/** A refusal as the route answers it: the app's error code and its HTTP status. */
export type ChunkRefusal = { error: string; status: number };

const NOT_FOUND: ChunkRefusal = { error: 'notFound', status: 404 };

/** The shared cores' error codes, with the status each is sent with. */
const REFUSALS: Record<string, ChunkRefusal> = {
  // Missing, deleted or someone else's: one answer for all three.
  notFound: NOT_FOUND,
  unauthorized: NOT_FOUND,
  alreadyDeleted: NOT_FOUND,
  cannotEditPublished: { error: 'cannotEditPublished', status: 409 },
  slugTaken: { error: 'slugTaken', status: 409 },
  descriptionRequired: { error: 'descriptionRequired', status: 422 },
  [TERMS_ACCEPTANCE_REQUIRED_ERROR]: TERMS_REFUSAL,
};

/**
 * Any other code is one of the core's validation messages, which are
 * English sentences for the web's form. {@link readChunkWriteRequest} has
 * already refused what the app's form can get wrong, each under a code, so
 * what is left here is a request the app did not build.
 */
export function toChunkRefusal(code: string): ChunkRefusal {
  return REFUSALS[code] ?? { error: 'invalidInput', status: 422 };
}

type ValidWrite = {
  title: string;
  slug: string | undefined;
  description: string | null;
  representativeFen: string;
  annotations: BoardAnnotations | undefined;
  feedbackTopics: ChunkFeedbackTopic[] | undefined;
  status: 'draft' | 'published';
};

/**
 * The marks of a request, or `null` when one of them is not a mark. The
 * rules for a mark are `parseBoardAnnotations`', which drops what breaks
 * them. That suits reading a stored row; here the marks replace the stored
 * ones, so a request that would lose any is refused instead.
 */
function readAnnotations(value: unknown): BoardAnnotations | null {
  if (!isPlainObject(value)) return null;
  const { arrows, circles } = value;
  if (!Array.isArray(arrows) || !Array.isArray(circles)) return null;
  const parsed = parseBoardAnnotations({ arrows, circles });
  return parsed.arrows.length === arrows.length && parsed.circles.length === circles.length
    ? parsed
    : null;
}

/**
 * The body of a create or an edit, or the refusal for what the app's form
 * can get wrong, under a code the app has a message for. The core validates
 * everything again (and the board's structure, which only it checks).
 */
export function readChunkWriteRequest(
  body: unknown,
  mode: 'create' | 'update'
): ValidWrite | ChunkRefusal {
  const invalid = (error: string): ChunkRefusal => ({ error, status: 422 });
  if (typeof body !== 'object' || body === null) return { error: 'invalidInput', status: 400 };
  const input = body as Partial<Record<keyof MobileChunkWriteRequest, unknown>>;

  if (typeof input.title !== 'string' || typeof input.representativeFen !== 'string') {
    return { error: 'invalidInput', status: 400 };
  }
  const title = input.title.trim();
  if (title.length === 0) return invalid('titleRequired');
  if (title.length > CHUNK_TITLE_MAX_LENGTH) return invalid('titleTooLong');

  let slug: string | undefined;
  if (input.slug !== undefined && input.slug !== null) {
    if (typeof input.slug !== 'string') return { error: 'invalidInput', status: 400 };
    slug = input.slug.trim() || undefined;
  }
  if (mode === 'create' && slug === undefined) return invalid('slugRequired');
  if (slug !== undefined) {
    if (slug.length > CHUNK_SLUG_MAX_LENGTH) return invalid('slugTooLong');
    if (!CHUNK_SLUG_PATTERN.test(slug)) return invalid('slugInvalid');
  }

  let description: string | null = null;
  if (input.description !== undefined && input.description !== null) {
    if (typeof input.description !== 'string') return { error: 'invalidInput', status: 400 };
    description = input.description.trim() || null;
    if (description !== null && description.length > CHUNK_DESCRIPTION_MAX_LENGTH) {
      return invalid('descriptionTooLong');
    }
  }

  let annotations: BoardAnnotations | undefined;
  if (input.annotations !== undefined) {
    const read = readAnnotations(input.annotations);
    if (read === null) return { error: 'invalidInput', status: 400 };
    annotations = read;
  }

  let feedbackTopics: ChunkFeedbackTopic[] | undefined;
  if (input.feedbackTopics !== undefined) {
    const parsed = parseFeedbackTopics(input.feedbackTopics);
    if (parsed === null) return { error: 'invalidInput', status: 400 };
    feedbackTopics = parsed;
  }

  if (input.status !== undefined && !isChunkStatus(input.status)) {
    return { error: 'invalidInput', status: 400 };
  }

  return {
    title,
    slug,
    description,
    representativeFen: input.representativeFen,
    annotations,
    feedbackTopics,
    status: input.status ?? 'draft',
  };
}

/**
 * Creates `userId`'s chunk. The caller has authenticated the member (not
 * suspended, with a profile) and charged `RATE_LIMITS.createChunk`. A chunk
 * starts as a draft unless the request says `published`, which then needs a
 * description, as on the web.
 */
export async function createMobileChunk(
  userId: string,
  write: ValidWrite
): Promise<MobileChunkWritten | ChunkRefusal> {
  const result = await createChunkForUser(userId, {
    title: write.title,
    slug: write.slug,
    description: write.description,
    representativeFen: write.representativeFen,
    annotations: write.annotations,
    status: write.status,
    feedbackTopics: write.feedbackTopics ?? [],
    userId,
  });
  return 'error' in result ? toChunkRefusal(result.error) : { id: result.id, slug: result.slug };
}

/** The id of `userId`'s own live chunk `slug`, or `undefined`. */
async function findOwnChunkId(userId: string, slug: string): Promise<string | undefined> {
  const shown = await readShownChunk(userId, slug);
  return shown?.row.authorId === userId ? shown.row.id : undefined;
}

/**
 * Edits `userId`'s draft `slug` and answers where it now is (a different
 * slug in the request renames it, and its comments follow). The caller has
 * authenticated the member and charged `RATE_LIMITS.updateChunk`.
 */
export async function updateMobileChunk(
  userId: string,
  slug: string,
  write: ValidWrite
): Promise<MobileChunkWritten | ChunkRefusal> {
  const id = await findOwnChunkId(userId, slug);
  if (id === undefined) return NOT_FOUND;
  const result = await updateChunkForUser(userId, id, {
    title: write.title,
    slug: write.slug,
    description: write.description,
    representativeFen: write.representativeFen,
    annotations: write.annotations,
    feedbackTopics: write.feedbackTopics,
    userId,
  });
  return 'error' in result ? toChunkRefusal(result.error) : { id, slug: write.slug ?? slug };
}

/**
 * Publishes `userId`'s draft `slug`: one-way, and only with a description.
 * The caller has authenticated the member and charged
 * `RATE_LIMITS.updateChunk`.
 */
export async function publishMobileChunk(
  userId: string,
  slug: string
): Promise<MobileChunkWritten | ChunkRefusal> {
  const id = await findOwnChunkId(userId, slug);
  if (id === undefined) return NOT_FOUND;
  const result = await publishChunkForUser(userId, id);
  return 'error' in result ? toChunkRefusal(result.error) : { id, slug };
}

/**
 * Deletes `userId`'s chunk `slug` (a soft delete, in either status). The
 * caller has authenticated the member and charged `RATE_LIMITS.deleteChunk`.
 */
export async function deleteMobileChunk(
  userId: string,
  slug: string
): Promise<{ success: true } | ChunkRefusal> {
  const id = await findOwnChunkId(userId, slug);
  if (id === undefined) return NOT_FOUND;
  const result = await deleteChunkForUser(userId, id);
  return 'error' in result ? toChunkRefusal(result.error) : { success: true };
}

/**
 * The chunk `slug` as `authorId` writes to its comment thread from the app,
 * or `null` when the app does not show them that chunk: the web's own
 * parameters for a comment on it (`getChunkPostParams`), with the chunk's
 * visibility asked for this member by the app's rules instead of the web's
 * (any live chunk), and the reply permission the web's form sends.
 */
export async function chunkWritableTopic(
  authorId: string,
  locale: string,
  slug: string
): Promise<MobileWritableTopic | null> {
  if (!(await readShownChunk(authorId, slug))) return null;
  const { formData: _formData, ...params } = await getChunkPostParams(locale, slug, new FormData());
  return {
    ...params,
    validateTopic: async (topicSlug: string) =>
      (await readShownChunk(authorId, topicSlug)) !== undefined,
    replyPermission: 'everyone',
  };
}
