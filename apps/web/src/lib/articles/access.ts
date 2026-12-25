/**
 * Name of the environment variable that decides who may write member
 * articles. Exported for the tests and the docs; read only through
 * {@link canWriteMemberArticles}.
 */
export const MEMBER_ARTICLES_ALLOWED_USER_IDS_ENV = 'MEMBER_ARTICLES_ALLOWED_USER_IDS';

/** The value of the variable that opens member articles to every member. */
const EVERYONE = '*';

/**
 * Whether `userId` may write member articles (会員記事): create, save,
 * publish and upload images, and see the "my articles" screens and menu
 * entry. Reading member articles is never gated by this.
 *
 * The answer comes from the environment variable
 * `MEMBER_ARTICLES_ALLOWED_USER_IDS`, a comma-separated list of user IDs.
 * Whitespace around the value and around each ID is ignored, and empty items
 * are dropped. Unset or empty lets nobody write; an item `*` lets every member
 * write; otherwise an ID must match exactly.
 *
 * @design Why an environment variable
 * Member articles ship to production before they are opened to everyone, so
 * a few chosen members can try them first. The list is short and changes
 * rarely, and an environment variable needs no schema or screen. Not taken:
 * a new value in `user_roles` (it needs an enum migration, and the admin
 * check reads whether a user's first role row is `admin`, which a second row
 * per user could break), and a grants table with an admin screen (too much
 * for a trial of a few people).
 *
 * The variable is read on every call, not once at module load, so a test can
 * stub it and a value changed in the deployment's environment is honoured by
 * the next request that sees it.
 *
 * @design Opening to every member
 * Set `MEMBER_ARTICLES_ALLOWED_USER_IDS=*`. The automated text check already
 * covers member articles, whoever may write them: the title, excerpt and
 * body of a published one are judged right after it is published or saved,
 * and by the ten-minute cron otherwise
 * (`src/lib/content/check-unchecked-article-texts.ts`), a long body in
 * several calls. The check records a verdict and tells the moderators; it
 * takes nothing down, so a flagged article stays published until a moderator
 * decides.
 *
 * What opening changes is the cost. A full-length article spends about 51
 * of the check's 6,666 daily units each time it is published or saved while
 * published, from the budget the posts, games and comments share, so about
 * 130 such writes use up the day and leave everything else waiting for the
 * next one. Before opening, look at how much of the budget a day uses
 * (`/admin/content-checks`), and raise it if articles will not fit
 * (`src/lib/content/text-check-budget.ts` says what the constants derive
 * from).
 */
export function canWriteMemberArticles(userId: string): boolean {
  const raw = process.env[MEMBER_ARTICLES_ALLOWED_USER_IDS_ENV]?.trim();
  if (!raw) return false;

  const allowed = raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  if (allowed.includes(EVERYONE)) return true;
  return allowed.includes(userId);
}
