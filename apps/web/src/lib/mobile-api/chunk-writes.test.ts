import {
  CHUNK_DESCRIPTION_MAX_LENGTH,
  CHUNK_EDIT_REQUEST_COMMENT_MAX_LENGTH,
  CHUNK_SLUG_MAX_LENGTH,
  CHUNK_SLUG_PATTERN,
  CHUNK_TITLE_MAX_LENGTH,
  MOBILE_CHUNK_FEEDBACK_TOPICS,
  MOBILE_CHUNK_STATUSES,
} from '@blindfold-chess/features/mobile-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BoardAnnotations } from '@/lib/board-annotations/types';
import {
  CHUNK_FEEDBACK_TOPICS,
  CHUNK_STATUSES,
  CHUNK_DESCRIPTION_MAX_LENGTH as WEB_DESCRIPTION_MAX,
  CHUNK_SLUG_MAX_LENGTH as WEB_SLUG_MAX,
  CHUNK_TITLE_MAX_LENGTH as WEB_TITLE_MAX,
} from '@/lib/chunks/validation';
import { EDIT_REQUEST_COMMENT_MAX_LENGTH } from '@/lib/edit-requests/shared';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { SLUG_PATTERN } from '@/lib/validations/slug';

import { readEditRequestSubmit, toEditRequestRefusal } from './chunk-edit-requests';
import {
  createMobileChunk,
  deleteMobileChunk,
  publishMobileChunk,
  readChunkWriteRequest,
  toChunkRefusal,
  updateMobileChunk,
} from './chunk-writes';

const core = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  publish: vi.fn(),
  remove: vi.fn(),
  shown: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/chunks/user-chunk-mutations', () => ({
  createChunkForUser: core.create,
  updateChunkForUser: core.update,
  publishChunkForUser: core.publish,
  deleteChunkForUser: core.remove,
}));
vi.mock('./chunks', () => ({ readShownChunk: core.shown }));
vi.mock('@/lib/chunk-edit-requests/mutations', () => ({}));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/app/[locale]/(public)/chunks/_lib/wrapper-config', () => ({}));

const FEN = '8/8/8/8/8/8/8/R3R3 w - - 0 1';
const body = { title: ' Rook battery ', slug: 'rook-battery', representativeFen: FEN };

describe('the limits the app is told', () => {
  it("are the web's own", () => {
    expect([
      CHUNK_TITLE_MAX_LENGTH,
      CHUNK_SLUG_MAX_LENGTH,
      CHUNK_DESCRIPTION_MAX_LENGTH,
      CHUNK_EDIT_REQUEST_COMMENT_MAX_LENGTH,
      CHUNK_SLUG_PATTERN.source,
      [...MOBILE_CHUNK_STATUSES],
      [...MOBILE_CHUNK_FEEDBACK_TOPICS],
    ]).toEqual([
      WEB_TITLE_MAX,
      WEB_SLUG_MAX,
      WEB_DESCRIPTION_MAX,
      EDIT_REQUEST_COMMENT_MAX_LENGTH,
      SLUG_PATTERN.source,
      [...CHUNK_STATUSES],
      [...CHUNK_FEEDBACK_TOPICS],
    ]);
  });
});

describe('readChunkWriteRequest', () => {
  it('trims the text and starts a new chunk as a draft', () => {
    expect(readChunkWriteRequest({ ...body, description: '  ' }, 'create')).toEqual({
      title: 'Rook battery',
      slug: 'rook-battery',
      description: null,
      representativeFen: FEN,
      annotations: undefined,
      feedbackTopics: undefined,
      status: 'draft',
    });
  });

  it.each([
    [{ arrows: [{ from: 'a1', to: 'e1', color: 'green' }], circles: [] }],
    [{ arrows: [], circles: [{ square: 'e8', color: 'blue' }] }],
    [{ arrows: [], circles: [] }],
  ])('takes the marks drawn on the board, none included: %j', (annotations) => {
    expect(readChunkWriteRequest({ ...body, annotations }, 'update')).toMatchObject({
      annotations,
    });
  });

  it.each([
    [{ ...body, title: '  ' }, 'titleRequired'],
    [{ ...body, title: 'x'.repeat(CHUNK_TITLE_MAX_LENGTH + 1) }, 'titleTooLong'],
    [{ ...body, slug: undefined }, 'slugRequired'],
    [{ ...body, slug: 'Rook Battery' }, 'slugInvalid'],
    [{ ...body, slug: 'a'.repeat(CHUNK_SLUG_MAX_LENGTH + 1) }, 'slugTooLong'],
    [{ ...body, description: 'x'.repeat(CHUNK_DESCRIPTION_MAX_LENGTH + 1) }, 'descriptionTooLong'],
  ])('refuses what the form can get wrong under its own code', (input, error) => {
    expect(readChunkWriteRequest(input, 'create')).toEqual({ error, status: 422 });
  });

  it.each([
    [null],
    ['text'],
    [{ ...body, title: 1 }],
    [{ ...body, representativeFen: undefined }],
    [{ ...body, feedbackTopics: ['board'] }],
    [{ ...body, status: 'archived' }],
    [{ ...body, annotations: null }],
    [{ ...body, annotations: { arrows: [] } }],
    [{ ...body, annotations: { arrows: [{ from: 'a1', to: 'a1', color: 'red' }], circles: [] } }],
    [{ ...body, annotations: { arrows: [], circles: [{ square: 'i9', color: 'red' }] } }],
    [{ ...body, annotations: { arrows: [], circles: [{ square: 'e4', color: 'pink' }] } }],
  ])('refuses a body the app did not build as invalid input: %j', (input) => {
    expect(readChunkWriteRequest(input, 'create')).toEqual({ error: 'invalidInput', status: 400 });
  });

  it('lets an edit leave the slug and the topics out', () => {
    expect(readChunkWriteRequest({ ...body, slug: undefined }, 'update')).toMatchObject({
      slug: undefined,
      feedbackTopics: undefined,
    });
  });
});

describe('the writes', () => {
  const write = {
    title: 'Rook battery',
    slug: 'renamed',
    description: 'Two rooks',
    representativeFen: FEN,
    annotations: undefined,
    feedbackTopics: undefined,
    status: 'draft' as const,
  };
  const annotations: BoardAnnotations = {
    arrows: [{ from: 'a1', to: 'e1', color: 'green' }],
    circles: [],
  };
  const own = { row: { id: 'k-1', authorId: 'me' }, blockedIds: [] };

  beforeEach(() => {
    vi.clearAllMocks();
    core.shown.mockResolvedValue(own);
    for (const fn of [core.update, core.publish, core.remove]) {
      fn.mockResolvedValue({ success: true });
    }
  });

  it('creates through the web core with the marks drawn on the board', async () => {
    core.create.mockResolvedValue({ success: true, id: 'k-1', slug: 'renamed' });

    expect(await createMobileChunk('me', { ...write, annotations })).toEqual({
      id: 'k-1',
      slug: 'renamed',
    });
    expect(core.create).toHaveBeenCalledWith(
      'me',
      expect.objectContaining({ userId: 'me', status: 'draft', annotations })
    );
  });

  it('edits the own chunk, the stored marks staying when none are sent', async () => {
    expect(await updateMobileChunk('me', 'rook-battery', write)).toEqual({
      id: 'k-1',
      slug: 'renamed',
    });
    const [userId, id, data] = core.update.mock.calls[0];
    expect([userId, id]).toEqual(['me', 'k-1']);
    expect(data.annotations).toBeUndefined();

    await updateMobileChunk('me', 'rook-battery', { ...write, annotations });
    expect(core.update.mock.calls[1][2]).toMatchObject({ annotations });
  });

  it("answers not found for someone else's chunk and for a hidden one, without writing", async () => {
    core.shown.mockResolvedValueOnce({ row: { id: 'k-2', authorId: 'them' }, blockedIds: [] });
    expect(await updateMobileChunk('me', 'theirs', write)).toEqual({
      error: 'notFound',
      status: 404,
    });
    core.shown.mockResolvedValueOnce(undefined);
    expect(await publishMobileChunk('me', 'hidden')).toEqual({ error: 'notFound', status: 404 });
    core.shown.mockResolvedValueOnce(undefined);
    expect(await deleteMobileChunk('me', 'hidden')).toEqual({ error: 'notFound', status: 404 });
    expect([core.update, core.publish, core.remove].flatMap((fn) => fn.mock.calls)).toEqual([]);
  });

  it("passes on the web core's refusals", async () => {
    core.update.mockResolvedValue({ error: 'cannotEditPublished' });
    expect(await updateMobileChunk('me', 'rook-battery', write)).toEqual({
      error: 'cannotEditPublished',
      status: 409,
    });
    core.publish.mockResolvedValue({ error: 'descriptionRequired' });
    expect(await publishMobileChunk('me', 'rook-battery')).toEqual({
      error: 'descriptionRequired',
      status: 422,
    });
  });
});

describe('the refusals', () => {
  it.each([
    ['slugTaken', { error: 'slugTaken', status: 409 }],
    ['unauthorized', { error: 'notFound', status: 404 }],
    ['alreadyDeleted', { error: 'notFound', status: 404 }],
    [TERMS_ACCEPTANCE_REQUIRED_ERROR, { error: 'termsAcceptanceRequired', status: 403 }],
    ['Invalid FEN structure: bad rank', { error: 'invalidInput', status: 422 }],
  ])('answer %s for a chunk as %j', (code, refusal) => {
    expect(toChunkRefusal(code)).toEqual(refusal);
  });

  it.each([
    ['nothingProposed', { error: 'nothingProposed', status: 422 }],
    ['alreadyHasPending', { error: 'alreadyHasPending', status: 409 }],
    ['chunkNotDraft', { error: 'chunkNotDraft', status: 409 }],
    ['unauthorized', { error: 'notFound', status: 404 }],
  ])('answer %s for an edit request as %j', (code, refusal) => {
    expect(toEditRequestRefusal(code)).toEqual(refusal);
  });
});

describe('readEditRequestSubmit', () => {
  it('reads the three optional texts and refuses anything else', () => {
    expect(readEditRequestSubmit({ proposedTitle: 'New', comment: null })).toEqual({
      proposedTitle: 'New',
      proposedDescription: undefined,
      comment: null,
    });
    expect(readEditRequestSubmit({ proposedTitle: 3 })).toBeNull();
    expect(readEditRequestSubmit('text')).toBeNull();
  });
});
