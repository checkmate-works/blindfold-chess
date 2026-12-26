import type { ServerTranslator } from '@/i18n/translator';

import type { ChallengeAttemptPlatform } from '@/lib/challenge/attempt-platform';
import type { ConsentDecision } from '@/lib/consent/consent-cookie';
import type { ConsentRegime } from '@/lib/consent/consent-regime';

import type { SignupProgress } from '../users/_lib/signup-progress';
import type { LikerKind } from './queries/dashboard-overview';
import type { UgcSource } from './queries/ugc-aggregation';

/**
 * Bucket → display label for the breakdowns that both dashboard views show.
 * Signup methods and platforms are named by `buildProviderNames` and
 * `buildPlatformNames`, which the users list uses too.
 */
export function buildKpiNames(t: ServerTranslator): {
  progress: Record<SignupProgress, string>;
  ugcSource: Record<UgcSource['name'], string>;
  liker: Record<LikerKind, string>;
  /** `likes.target_type` is free text in the database: a new kind has no name yet. */
  likeTarget: Partial<Record<string, string>>;
  consentDecision: Record<ConsentDecision, string>;
  consentNoticeDecision: Record<ConsentDecision, string>;
  consentRegime: Record<ConsentRegime, string>;
} {
  return {
    progress: {
      completed: t('dashboardKpi.signupProgressNames.completed'),
      noUsername: t('dashboardKpi.signupProgressNames.noUsername'),
      emailUnconfirmed: t('dashboardKpi.signupProgressNames.emailUnconfirmed'),
    },
    ugcSource: {
      topic_posts: t('dashboardKpi.sourceNames.topic_posts'),
      positions: t('dashboardKpi.sourceNames.positions'),
      chunks: t('dashboardKpi.sourceNames.chunks'),
      games: t('dashboardKpi.sourceNames.games'),
      repertoires: t('dashboardKpi.sourceNames.repertoires'),
      repertoire_lines: t('dashboardKpi.sourceNames.repertoire_lines'),
    },
    liker: {
      member: t('dashboardKpi.likerNames.member'),
      visitor: t('dashboardKpi.likerNames.visitor'),
    },
    likeTarget: {
      topic_post: t('dashboardKpi.likeTargetNames.topic_post'),
      position: t('dashboardKpi.likeTargetNames.position'),
      chunk: t('dashboardKpi.likeTargetNames.chunk'),
      repertoire: t('dashboardKpi.likeTargetNames.repertoire'),
      game: t('dashboardKpi.likeTargetNames.game'),
      game_comment: t('dashboardKpi.likeTargetNames.game_comment'),
      announcement: t('dashboardKpi.likeTargetNames.announcement'),
      member_joined: t('dashboardKpi.likeTargetNames.member_joined'),
      challenge_rank_update: t('dashboardKpi.likeTargetNames.challenge_rank_update'),
    },
    consentDecision: {
      granted: t('dashboardKpi.consentDecisionNames.granted'),
      denied: t('dashboardKpi.consentDecisionNames.denied'),
    },
    consentNoticeDecision: {
      granted: t('dashboardKpi.consentNoticeDecisionNames.granted'),
      denied: t('dashboardKpi.consentNoticeDecisionNames.denied'),
    },
    consentRegime: {
      opt_in: t('dashboardKpi.consentRegimeNames.opt_in'),
      opt_out: t('dashboardKpi.consentRegimeNames.opt_out'),
    },
  };
}

/** Platform a challenge was started on → display label. */
export function buildChallengePlatformNames(
  t: ServerTranslator
): Record<ChallengeAttemptPlatform, string> {
  return {
    web: t('challengePlatformStats.platformWeb'),
    ios: t('challengePlatformStats.platformIos'),
    android: t('challengePlatformStats.platformAndroid'),
    app_unknown: t('challengePlatformStats.platformAppUnknown'),
    untracked: t('challengePlatformStats.platformUntracked'),
  };
}

/**
 * The admin list of each UGC source. Positions have two, one per type, so
 * their row links to neither; games and repertoires have none.
 */
export const UGC_SOURCE_PAGES: Partial<Record<UgcSource['name'], string>> = {
  topic_posts: '/admin/topic_posts',
  chunks: '/admin/chunks',
};

/** The admin list of each likeable kind that has one, by `likes.target_type`. */
export const LIKE_TARGET_PAGES: Partial<Record<string, string>> = {
  topic_post: '/admin/topic_posts',
  chunk: '/admin/chunks',
  announcement: '/admin/announcements',
};

/** The users list has one filter for both kinds of incomplete registration. */
export function signupProgressHref(progress: SignupProgress): string | undefined {
  return progress === 'completed' ? undefined : '/admin/users?status=anonymous';
}
