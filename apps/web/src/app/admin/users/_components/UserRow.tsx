import Link from 'next/link';

import { AdminBadge } from '@/app/admin/_components/AdminBadge';
import { AdminExternalLink } from '@/app/admin/_components/AdminExternalLink';
import { MaskedEmail } from '@/app/admin/_components/MaskedEmail';
import { countryName } from '@/app/admin/_lib/country-name';
import { formatDate } from '@/app/admin/_lib/format';
import {
  type TimeZoneCountrySummary,
  isDeclaredCountryUnseen,
} from '@blindfold-chess/features/streak';
import type { User } from '@supabase/supabase-js';

import type { SignupPlatform } from '@/lib/users/signup-platform';

import type { ActiveMemberEngagement } from '../../_lib/active-engagement';
import type { AdminUserFilters } from '../_lib/filters';
import type { SignupMethod } from '../_lib/signup-method';
import { type PlatformNames, signupPlatformBucketOf } from '../_lib/signup-platform-label';
import { CopyUserIdButton } from './CopyUserIdButton';
import { CountryFilterFlag } from './CountryFilterFlag';
import { SignupMethodIcon } from './SignupMethodIcon';
import { SignupPlatformIcon } from './SignupPlatformIcon';
import { StatusBadge } from './StatusBadge';
import { TimeZoneCountryFlags, hasTimeZoneCountry } from './TimeZoneCountryFlags';

type Profile = {
  id: string;
  username: string | null;
  country: string | null;
  bannedAt: Date | null;
  deletedAt: Date | null;
};

type UserRowProps = {
  user: User;
  profile: Profile | undefined;
  /** Filters currently applied — carried over by the country flag's filter link. */
  filters: AdminUserFilters;
  banReason: string | null;
  signupMethod: SignupMethod;
  /** Where the member registered; null when it was not recorded. */
  signupPlatform: SignupPlatform | null;
  /** Where the member's practice days place them; undefined when they never practised. */
  timeZoneCountry: TimeZoneCountrySummary | undefined;
  /**
   * How engaged the member was in the period of the active members filter.
   * Its cells are left out when undefined, as their headers are without that
   * filter.
   */
  engagement?: ActiveMemberEngagement;
  /** "Now in {country}", the hover text of a travelling member's second flag. */
  nowInCountry: (country: string) => string;
  /** Each platform's name, and the text for a member with none recorded. */
  platformLabels: PlatformNames;
  labels: {
    anonymous: string;
    deleted: string;
    banned: string;
    active: string;
    viewDetail: string;
    google: string;
    apple: string;
    email: string;
    unknown: string;
    copyUserId: string;
    copyUserIdSuccess: string;
    revealEmail: string;
    hideEmail: string;
    filterByCountry: string;
    declaredCountryUnseen: string;
    /** Hover text of the mismatch badge, given the declared country's name. */
    declaredCountryUnseenTitle: (country: string) => string;
  };
};

export function UserRow({
  user,
  profile,
  filters,
  banReason,
  signupMethod,
  signupPlatform,
  timeZoneCountry,
  engagement,
  nowInCountry,
  platformLabels,
  labels,
}: UserRowProps) {
  return (
    <tr key={user.id} className="border-t border-border">
      <td className="px-4 py-3">
        <CopyUserIdButton
          userId={user.id}
          labels={{
            copyUserId: labels.copyUserId,
            copyUserIdSuccess: labels.copyUserIdSuccess,
          }}
        />
      </td>
      <td className="px-4 py-3">
        <MaskedEmail
          email={user.email}
          labels={{ revealEmail: labels.revealEmail, hideEmail: labels.hideEmail }}
        />
      </td>
      <td className="whitespace-nowrap px-4 py-3">
        {profile?.username ? (
          <AdminExternalLink path={`/u/${encodeURIComponent(profile.username)}`}>
            {profile.username}
          </AdminExternalLink>
        ) : null}
        {/* Trailing, and outside the profile link: a leading flag would indent
            the names of flagged users only (users without a country get no
            placeholder), breaking the column's scannability — and a link may
            not nest inside another link. */}
        {profile?.country ? (
          <CountryFilterFlag
            code={profile.country}
            filters={filters}
            label={labels.filterByCountry}
          />
        ) : null}
        {/* The country the device clock places them in, in parentheses after
            the declared one (`🇯🇵 (🇰🇷)`), so the two read as a pair: a column
            of its own was too wide for what is usually one more flag. */}
        {hasTimeZoneCountry(timeZoneCountry) ? (
          <span className="ml-1 inline-flex items-center text-muted-foreground">
            (<TimeZoneCountryFlags summary={timeZoneCountry} nowLabel={nowInCountry} />)
          </span>
        ) : null}
        {profile?.country && isDeclaredCountryUnseen(profile.country, timeZoneCountry) && (
          <span
            className="ml-2"
            title={labels.declaredCountryUnseenTitle(countryName(profile.country))}
          >
            <AdminBadge variant="warning">{labels.declaredCountryUnseen}</AdminBadge>
          </span>
        )}
      </td>
      <td className="px-4 py-3">
        <StatusBadge
          profile={profile}
          banReason={banReason}
          labels={{
            anonymous: labels.anonymous,
            deleted: labels.deleted,
            banned: labels.banned,
            active: labels.active,
          }}
        />
      </td>
      <td className="px-4 py-3">
        <SignupMethodIcon method={signupMethod} label={labels[signupMethod]} />
      </td>
      <td className="px-4 py-3">
        <SignupPlatformIcon
          platform={signupPlatform}
          label={platformLabels[signupPlatformBucketOf(signupPlatform)]}
        />
      </td>
      <td className="px-4 py-3 text-muted-foreground">{formatDate(user.created_at)}</td>
      {engagement && (
        <>
          <td className="px-4 py-3 text-right tabular-nums">{engagement.activeDays}</td>
          <td className="px-4 py-3 text-right tabular-nums">{engagement.practiceDays}</td>
          <td className="px-4 py-3 text-right tabular-nums">{engagement.contributionDays}</td>
          <td className="px-4 py-3 text-right tabular-nums">
            {engagement.expEarned.toLocaleString('en')}
          </td>
          {/* As stored: a calendar day, which a Date would shift to the
              previous one in time zones behind UTC. */}
          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
            {engagement.lastActiveDate}
          </td>
        </>
      )}
      <td className="px-4 py-3">
        <Link href={`/admin/users/${user.id}`} className="text-primary hover:underline">
          {labels.viewDetail}
        </Link>
      </td>
    </tr>
  );
}
