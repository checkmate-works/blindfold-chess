import type { TimeZoneCountrySummary } from '@blindfold-chess/features/streak';
import type { User } from '@supabase/supabase-js';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { EMPTY_ADMIN_USER_FILTERS } from '../_lib/filters';
import { type PlatformNames, SIGNUP_PLATFORM_BUCKETS } from '../_lib/signup-platform-label';
import { UserRow } from './UserRow';

afterEach(cleanup);

const user = { id: 'user-1', email: 'a@example.com', created_at: '2026-01-01T00:00:00Z' } as User;

const labels = {
  anonymous: 'Anonymous',
  deleted: 'Deleted',
  banned: 'Banned',
  active: 'Active',
  viewDetail: 'View',
  google: 'Google',
  apple: 'Apple',
  email: 'Email',
  unknown: 'Unknown',
  copyUserId: 'Copy',
  copyUserIdSuccess: 'Copied',
  revealEmail: 'Reveal',
  hideEmail: 'Hide',
  filterByCountry: 'Filter by country',
  declaredCountryUnseen: 'Not seen',
  declaredCountryUnseenTitle: (country: string) => `${country} not seen`,
};

const platformLabels = Object.fromEntries(
  SIGNUP_PLATFORM_BUCKETS.map((bucket) => [bucket, bucket])
) as PlatformNames;

/** A member who practised only in `country`. */
function summaryIn(country: string): TimeZoneCountrySummary {
  const code = country as NonNullable<TimeZoneCountrySummary['primary']>;
  return {
    primary: code,
    latest: null,
    countries: [
      { country: code, days: 5, recentDays: 5, firstDate: '2026-01-01', lastDate: '2026-01-05' },
    ],
  } as TimeZoneCountrySummary;
}

function renderUsernameCell(country: string | null, summary: TimeZoneCountrySummary | undefined) {
  const { container } = render(
    <table>
      <tbody>
        <UserRow
          user={user}
          profile={{ id: user.id, username: 'kota', country, bannedAt: null, deletedAt: null }}
          filters={EMPTY_ADMIN_USER_FILTERS}
          banReason={null}
          signupMethod="email"
          signupPlatform={null}
          timeZoneCountry={summary}
          nowInCountry={(name) => `Now in ${name}`}
          platformLabels={platformLabels}
          labels={labels}
        />
      </tbody>
    </table>
  );
  return container.querySelectorAll('td')[2];
}

describe('UserRow username cell', () => {
  it('follows the declared flag with the time-zone flag in parentheses', () => {
    const cell = renderUsernameCell('JP', summaryIn('KR'));

    expect(cell.textContent).toMatch(/kota.*🇯🇵\(🇰🇷\)/u);
  });

  it('adds no parentheses for a member with no time-zone country', () => {
    const cell = renderUsernameCell('JP', undefined);

    expect(cell.textContent).not.toContain('(');
  });
});
