import { describe, expect, it } from 'vitest';

import { signupProgressHref } from './kpi-names';

describe('signupProgressHref', () => {
  it.each([
    ['completed', '/admin/users?status=completed'],
    ['noUsername', '/admin/users?status=anonymous'],
    ['emailUnconfirmed', '/admin/users?status=anonymous'],
  ] as const)('links %s to the users list filtered by status', (progress, href) => {
    expect(signupProgressHref(progress)).toBe(href);
  });
});
