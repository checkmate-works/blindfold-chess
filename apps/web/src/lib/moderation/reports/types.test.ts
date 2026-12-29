import { describe, expect, it } from 'vitest';

import { isReportReason, isReportTargetType, reportTargetKey } from './types';

describe('report vocabulary guards', () => {
  it.each([
    'topic_post',
    'game_comment',
    'user',
    'chunk',
    'position',
    'game',
    'article',
    'chunk_edit_request',
    'position_edit_request',
  ])('accepts the target type %s', (value) => {
    expect(isReportTargetType(value)).toBe(true);
  });

  it.each(['repertoire', 'shared_game', '', null, 1, 'toString'])(
    'rejects %j as a target type',
    (value) => {
      expect(isReportTargetType(value)).toBe(false);
    }
  );

  it('accepts every reason and rejects anything else', () => {
    expect(isReportReason('spam')).toBe(true);
    expect(isReportReason('other')).toBe(true);
    expect(isReportReason('rude')).toBe(false);
    expect(isReportReason(undefined)).toBe(false);
  });
});

describe('reportTargetKey', () => {
  it('joins the type and id with a colon', () => {
    expect(reportTargetKey('topic_post', 'abc')).toBe('topic_post:abc');
  });
});
