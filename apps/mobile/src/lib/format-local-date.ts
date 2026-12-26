/**
 * The date something happened, in the app's language ("Nov 28, 2026"). The
 * month is a name because figures alone read as two different days: 3/4/2026
 * is March 4 to an American and April 3 to most other readers of English.
 */
export function formatLocalDate(iso: string, language: string): string {
  return new Date(iso).toLocaleDateString(language, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
