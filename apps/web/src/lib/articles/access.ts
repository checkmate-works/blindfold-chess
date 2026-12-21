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
 * Set `MEMBER_ARTICLES_ALLOWED_USER_IDS=*`. Before doing that, add member
 * article bodies to the automated text check of members' posts
 * (`src/lib/content/text-check.ts`). They are left out while only chosen
 * members can write: checking them needs three check columns on `articles`
 * and a scheduled job, and long bodies would spend a large share of the daily
 * budget. Once anyone can write, an unchecked body is a gap.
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
