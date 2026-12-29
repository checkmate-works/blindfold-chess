import { describe, expect, it } from 'vitest';

import { ADMIN_NOTIFICATION_KINDS, adminNotificationKind } from './kinds';

const kinds = Object.entries(ADMIN_NOTIFICATION_KINDS);
const TARGET = { targetType: 'topic_post', targetId: '00000000-0000-4000-8000-000000000001' };

describe('ADMIN_NOTIFICATION_KINDS', () => {
  it.each(kinds)(
    '%s links inside the admin panel, with or without a target',
    (_kind, definition) => {
      for (const href of [
        definition.href(TARGET),
        definition.href({ targetType: null, targetId: null }),
        definition.listHref,
      ]) {
        expect(href).toMatch(/^\/admin(\/|$)/);
        // An undefined segment would be a link that silently goes nowhere.
        expect(href).not.toMatch(/null|undefined/);
      }
    }
  );

  it.each(kinds)('%s has a label and a count wording of its own', (_kind, definition) => {
    expect(definition.label.trim()).not.toBe('');
    expect(definition.emailNoun[0]).not.toBe(definition.emailNoun[1]);
  });

  it('keeps the list link of an email free of any target id', () => {
    // An email links to list pages, never to one target (see digest.ts).
    for (const [, definition] of kinds) {
      expect(definition.listHref).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    }
  });

  it('sends a reported target to its own page in the report queue', () => {
    expect(adminNotificationKind('content_report').href(TARGET)).toBe(
      `/admin/reports/topic_post/${TARGET.targetId}`
    );
  });

  it('gives a block no page of its own, only the blocks in the activity log', () => {
    expect(adminNotificationKind('member_block').href(TARGET)).toBe(
      '/admin/activity-log?action=block'
    );
  });
});

describe('new_supporter', () => {
  it('opens the member, since a one-time supporter is not on the supporters page', () => {
    expect(adminNotificationKind('new_supporter').href({ ...TARGET, targetType: 'user' })).toBe(
      `/admin/users/${TARGET.targetId}`
    );
  });
});

describe('links of the content check kinds', () => {
  it.each([
    ['avatar_flagged', 'avatar'],
    ['bio_flagged', 'bio'],
    ['post_text_flagged', 'post'],
    ['game_text_flagged', 'game'],
    ['game_comment_text_flagged', 'game_comment'],
    ['chunk_text_flagged', 'chunk'],
    ['chunk_edit_request_text_flagged', 'chunk_edit_request'],
    ['problem_text_flagged', 'problem'],
    ['problem_revision_text_flagged', 'problem_revision'],
    ['position_edit_request_text_flagged', 'position_edit_request'],
    ['article_text_flagged', 'article'],
  ] as const)('%s opens the %s tab of the review queue, naming no target', (kind, tab) => {
    const definition = adminNotificationKind(kind);
    expect(definition.href(TARGET)).toBe(`/admin/flagged-content?kind=${tab}`);
    expect(definition.listHref).toBe(`/admin/flagged-content?kind=${tab}`);
  });

  it.each(['text_check_budget_half', 'text_check_budget_exhausted'] as const)(
    '%s, about the check itself, opens its status page',
    (kind) => {
      expect(adminNotificationKind(kind).listHref).toBe('/admin/content-checks');
    }
  );
});

describe('adminNotificationKind', () => {
  it('returns the definition of a known kind', () => {
    expect(adminNotificationKind('member_block')).toBe(ADMIN_NOTIFICATION_KINDS.member_block);
  });

  it('answers for a kind this deployment does not know, so the inbox still lists the row', () => {
    const unknown = adminNotificationKind('written_by_a_newer_deployment');
    expect(unknown.label).toBe('written_by_a_newer_deployment');
    expect(unknown.href({ targetType: null, targetId: null })).toBe('/admin/notifications');
  });

  it('does not take an inherited property name for a kind', () => {
    expect(adminNotificationKind('toString').label).toBe('toString');
  });
});
