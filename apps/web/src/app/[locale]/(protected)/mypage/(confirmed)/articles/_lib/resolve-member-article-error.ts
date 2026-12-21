import type { TranslatorWithHas } from '@/i18n/translator';

const MODERATION_PREFIX = 'moderation.';

/**
 * Turn an error code from the member article actions into display text.
 *
 * Codes are resolved the way the topic post forms resolve theirs: a plain
 * code is a key under the form's own `memberArticles.errors`, a code that
 * already names another namespace (`moderation.termsAcceptanceRequired`, which
 * the posting guard shares with every member post) is read from that
 * namespace, and anything neither knows falls back to the generic message.
 *
 * The moderation translator is passed in already scoped to `moderation`
 * rather than as a root translator: the client dictionary of `/mypage` is
 * scoped, and only a literal namespace at the call site gets `moderation`
 * shipped with it.
 */
export function resolveMemberArticleError(
  code: string,
  t: TranslatorWithHas,
  tModeration: TranslatorWithHas
): string {
  if (code.startsWith(MODERATION_PREFIX)) {
    const key = code.slice(MODERATION_PREFIX.length);
    return tModeration.has(key) ? tModeration(key) : t('errors.generic');
  }
  const key = `errors.${code}`;
  return t.has(key) ? t(key) : t('errors.generic');
}
