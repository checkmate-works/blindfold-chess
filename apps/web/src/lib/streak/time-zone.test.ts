import { TIME_ZONE_HEADER } from '@blindfold-chess/features/streak';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { knownTimeZone, resetKnownTimeZonesForTest, timeZoneFromRequest } from './time-zone';

const mockExecute = vi.fn();

vi.mock('@/lib/db', () => ({
  db: { execute: (...args: unknown[]) => mockExecute(...args) },
}));

const POSTGRES_ZONES = [{ name: 'Asia/Tokyo' }, { name: 'America/New_York' }, { name: 'UTC' }];

describe('knownTimeZone', () => {
  beforeEach(() => {
    resetKnownTimeZonesForTest();
    mockExecute.mockResolvedValue(POSTGRES_ZONES);
  });

  it('accepts a zone Postgres lists', async () => {
    expect(await knownTimeZone('Asia/Tokyo')).toBe('Asia/Tokyo');
  });

  it('refuses names Postgres does not list, such as an abbreviation', async () => {
    expect(await knownTimeZone('JST')).toBeNull();
    expect(await knownTimeZone("UTC'; drop table x; --")).toBeNull();
  });

  it('refuses a missing, empty, non-string or overlong value without querying', async () => {
    expect(await knownTimeZone(null)).toBeNull();
    expect(await knownTimeZone('')).toBeNull();
    expect(await knownTimeZone(9)).toBeNull();
    expect(await knownTimeZone(`Asia/${'x'.repeat(64)}`)).toBeNull();
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('loads the list once per instance', async () => {
    await knownTimeZone('Asia/Tokyo');
    await knownTimeZone('UTC');

    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it("reads the list on the caller's transaction when given one", async () => {
    const txExecute = vi.fn().mockResolvedValue(POSTGRES_ZONES);

    expect(await knownTimeZone('UTC', { execute: txExecute } as never)).toBe('UTC');
    expect(txExecute).toHaveBeenCalledTimes(1);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('forgets a failed load so the next call retries', async () => {
    mockExecute.mockRejectedValueOnce(new Error('connection reset'));

    await expect(knownTimeZone('UTC')).rejects.toThrow('connection reset');
    expect(await knownTimeZone('UTC')).toBe('UTC');
    expect(mockExecute).toHaveBeenCalledTimes(2);
  });
});

describe('timeZoneFromRequest', () => {
  it('reads the header the app sends', () => {
    const request = new Request('https://example.test', {
      headers: { [TIME_ZONE_HEADER]: 'Asia/Tokyo' },
    });
    expect(timeZoneFromRequest(request)).toBe('Asia/Tokyo');
  });

  it('is null when the header is missing', () => {
    expect(timeZoneFromRequest(new Request('https://example.test'))).toBeNull();
  });
});
