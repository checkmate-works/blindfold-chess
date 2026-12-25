/**
 * Barrel for the admin KPI queries. Preserves the pre-split public API
 * exactly so external imports (page, components, tests) do not need to change.
 */
export { aggregateByDay, fillDateRange, type DailyCount } from './aggregate-by-day';
export { getNewUsersPerDay } from './auth-users';
export { getPostsPerDay } from './ugc-aggregation';
export { getKpiSummary, type KpiSummary, type UgcBreakdownRow } from './kpi-summary';
export {
  getDashboardOverview,
  type DashboardMetricKey,
  type DashboardOverview,
  type LikerKind,
  type BucketTotals,
} from './dashboard-overview';
export { sumAttempts, type ChallengePlatformCounts } from './challenge-attempts';
export { getDashboardSummary, type DashboardSummary } from './dashboard-summary';
export {
  getActiveMemberEngagement,
  getActiveMembers,
  type ActiveMembersOverview,
} from './active-members';
export type {
  ActiveEngagementOverview,
  ActiveMemberEngagement,
  EngagementSortKey,
  FrequencyBucket,
  LifecycleCounts,
  MemberEngagement,
  TopMember,
} from '../active-engagement';
export type { MemberActivityDay } from '../active-members';
