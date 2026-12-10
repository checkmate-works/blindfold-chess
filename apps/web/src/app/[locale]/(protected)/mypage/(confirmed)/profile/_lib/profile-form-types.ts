import type { Profile } from '@/lib/db';

export type ProfileFormProps = {
  locale: string;
  profile: Profile;
  /**
   * Whether to ask the arrival-announcement question after the next change
   * saved here: the member joined within `JOIN_ANNOUNCEMENT_REASK_DAYS` and
   * has not answered it.
   */
  askJoinAnnouncement: boolean;
};

export type ProfileFormError = { message: string; field?: string } | null;
