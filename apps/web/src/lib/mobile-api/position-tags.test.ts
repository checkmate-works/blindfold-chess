import { DEFAULT_LOCALE } from '@/config';
import type { MobileChunkSummary } from '@blindfold-chess/features/mobile-api';
import { POSITION_DRAFT_MAX_TAG_IDS } from '@blindfold-chess/features/position-draft';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { getBlockedUserIds } from '@/lib/moderation/__mocks__/block';

import { getMobilePositionTags, parseChunkIds, parseTagLocale } from './position-tags';

vi.mock('@/lib/auth');
vi.mock('@/lib/moderation/block');

const getAllAvailableThemes = vi.fn();
vi.mock('@/lib/themes/queries', () => ({
  getAllAvailableThemes: (...args: unknown[]) => getAllAvailableThemes(...args),
}));

const readMobileChunksByIds = vi.fn();
vi.mock('./chunks', () => ({
  readMobileChunksByIds: (...args: unknown[]) => readMobileChunksByIds(...args),
}));

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const chunk = (id: string) => ({ id, title: `Chunk ${id}` }) as MobileChunkSummary;

beforeEach(() => {
  userHasProfile.mockReset().mockResolvedValue(true);
  getBlockedUserIds.mockReset().mockResolvedValue([]);
  getAllAvailableThemes.mockReset().mockResolvedValue([]);
  readMobileChunksByIds.mockReset().mockResolvedValue(new Map());
});

describe('parseTagLocale', () => {
  it('keeps a language the site has and reads anything else as the default', () => {
    expect(parseTagLocale('ja')).toBe('ja');
    expect(parseTagLocale('xx')).toBe(DEFAULT_LOCALE);
    expect(parseTagLocale(null)).toBe(DEFAULT_LOCALE);
  });
});

describe('parseChunkIds', () => {
  it('reads a missing or empty value as no ids', () => {
    expect(parseChunkIds(null)).toEqual([]);
    expect(parseChunkIds('')).toEqual([]);
  });

  it('drops what is not a UUID and keeps the rest in order, each once', () => {
    expect(parseChunkIds(`${uuid(2)},nope,, ${uuid(1)},${uuid(2)},1;drop`)).toEqual([
      uuid(2),
      uuid(1),
    ]);
  });

  it('lower-cases an id, as the database returns it', () => {
    const id = 'abcdef00-0000-4000-8000-000000000001';
    expect(parseChunkIds(id.toUpperCase())).toEqual([id]);
  });

  it('keeps no more ids than a draft may hold, malformed ones not counted', () => {
    const ids = Array.from({ length: POSITION_DRAFT_MAX_TAG_IDS + 1 }, (_, n) => uuid(n));
    expect(parseChunkIds(['nope', ...ids].join(','))).toEqual(
      ids.slice(0, POSITION_DRAFT_MAX_TAG_IDS)
    );
  });
});

describe('getMobilePositionTags', () => {
  it('sends a theme as its five fields, without the example positions or the reading', async () => {
    getAllAvailableThemes.mockResolvedValue([
      {
        id: 't1',
        slug: 'pin',
        label: 'ピン',
        category: 'tactics',
        definition: '動けない駒',
        reading: 'ぴん',
        previewFen: '8/8/8/8/8/8/8/8 w - - 0 1',
        positions: [{ fen: '8/8/8/8/8/8/8/8 w - - 0 1', sortOrder: 0, caption: 'c' }],
      },
    ]);

    const { themes } = await getMobilePositionTags('u1', { locale: 'ja', chunkIds: [] });

    expect(getAllAvailableThemes).toHaveBeenCalledWith('ja');
    expect(themes).toStrictEqual([
      { id: 't1', slug: 'pin', label: 'ピン', category: 'tactics', definition: '動けない駒' },
    ]);
  });

  it('sends the chunks in the order asked for, leaving out those the viewer may not see', async () => {
    getBlockedUserIds.mockResolvedValue(['blocked']);
    readMobileChunksByIds.mockResolvedValue(
      new Map([uuid(1), uuid(3)].map((id) => [id, chunk(id)]))
    );
    const chunkIds = [uuid(3), uuid(2), uuid(1)];

    const { chunks } = await getMobilePositionTags('u1', { locale: 'en', chunkIds });

    expect(getBlockedUserIds).toHaveBeenCalledWith('u1');
    expect(readMobileChunksByIds).toHaveBeenCalledWith('u1', chunkIds, ['blocked']);
    expect(chunks).toEqual([chunk(uuid(3)), chunk(uuid(1))]);
  });

  it('sends no chunk to a user without a username, who could not report it', async () => {
    userHasProfile.mockResolvedValue(false);
    readMobileChunksByIds.mockResolvedValue(new Map([[uuid(1), chunk(uuid(1))]]));

    const { chunks } = await getMobilePositionTags('u1', { locale: 'en', chunkIds: [uuid(1)] });

    expect(chunks).toEqual([]);
    expect(readMobileChunksByIds).not.toHaveBeenCalled();
  });

  it('sends no chunks and looks none up when none are asked for', async () => {
    const { chunks } = await getMobilePositionTags('u1', { locale: 'en', chunkIds: [] });

    expect(chunks).toEqual([]);
    expect(readMobileChunksByIds).not.toHaveBeenCalled();
  });
});
