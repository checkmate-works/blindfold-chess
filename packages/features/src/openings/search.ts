/**
 * Whether an opening is one a search asks for.
 *
 * A query matches, ignoring case and the spaces around it, anywhere in the
 * name shown in the reader's language, the English name, the ECO code or the
 * slug: someone who knows an opening by its English name or its code finds it
 * whatever language they read in. A blank query matches every opening.
 *
 * Apart from the index so that a web page that is sent its openings by the
 * server does not also bundle the whole list.
 *
 * @param displayName - The opening's name in the reader's language.
 */
export function openingMatchesQuery(
  opening: { name: string; ecoCode: string; slug: string },
  displayName: string,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  return [displayName, opening.name, opening.ecoCode, opening.slug].some(
    (text) => text.toLowerCase().includes(q),
  );
}
