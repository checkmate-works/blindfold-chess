import { describe, expect, it } from 'vitest';

import { actionBadgeVariant } from './action-badge';

describe('actionBadgeVariant', () => {
  it.each([
    ['ban', 'danger'],
    ['unban', 'success'],
    ['create_grant', 'success'],
    ['create_point_grant', 'success'],
    ['feature_puzzle', 'success'],
    ['feature_memory_position', 'success'],
    ['delete_post', 'caution'],
    ['delete_position', 'caution'],
    ['delete_challenge_result', 'caution'],
    ['revoke_grant', 'caution'],
    ['unfeature_puzzle', 'caution'],
    ['unfeature_memory_position', 'caution'],
    ['delete_game_comment', 'caution'],
    ['reset_profile', 'caution'],
    ['resolve_report', 'caution'],
    ['dismiss_report', 'neutral'],
    ['grant_rank', 'neutral'],
    ['delete_chunk', 'neutral'],
    ['remove_article', 'caution'],
    ['remove_problem_revision', 'caution'],
  ])('draws %s as %s', (action, variant) => {
    expect(actionBadgeVariant(action)).toBe(variant);
  });

  it('draws a stored value that is no longer a known action as neutral', () => {
    expect(actionBadgeVariant('retired_action')).toBe('neutral');
  });

  it('does not read inherited object properties as actions', () => {
    expect(actionBadgeVariant('toString')).toBe('neutral');
    expect(actionBadgeVariant('constructor')).toBe('neutral');
  });
});
