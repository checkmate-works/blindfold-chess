/**
 * `text` as a search compares it: lower case, without combining marks, so
 * that "japon" finds "Japón". Fold both what is typed and what is searched.
 */
export function foldForSearch(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
