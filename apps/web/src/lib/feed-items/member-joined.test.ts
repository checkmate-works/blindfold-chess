import { describe, expect, it } from 'vitest';

import { isWithinJoinAnnouncementReaskWindow } from './member-joined';

const DAY = 24 * 60 * 60 * 1000;
const joinedAt = new Date('2026-12-01T09:00:00Z');

describe('isWithinJoinAnnouncementReaskWindow', () => {
  it('holds from joining until just before seven days have passed', () => {
    expect(isWithinJoinAnnouncementReaskWindow(joinedAt, joinedAt)).toBe(true);
    expect(
      isWithinJoinAnnouncementReaskWindow(joinedAt, new Date(joinedAt.getTime() + 7 * DAY - 1))
    ).toBe(true);
  });

  it('ends once seven days have passed', () => {
    expect(
      isWithinJoinAnnouncementReaskWindow(joinedAt, new Date(joinedAt.getTime() + 7 * DAY))
    ).toBe(false);
    expect(
      isWithinJoinAnnouncementReaskWindow(joinedAt, new Date(joinedAt.getTime() + 30 * DAY))
    ).toBe(false);
  });
});
