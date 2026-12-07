/**
 * Mail providers whose misspellings are worth catching, most used first:
 * when a typed domain is one edit away from more than one of them, the
 * earlier one is suggested. Only large providers are here, because a
 * suggestion toward a small one would fire on unrelated real domains.
 */
const SUGGESTED_DOMAINS = [
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "yahoo.co.jp",
  "docomo.ne.jp",
  "ezweb.ne.jp",
  "softbank.ne.jp",
  "hotmail.co.jp",
  "outlook.jp",
  "live.com",
  "aol.com",
  "hotmail.es",
  "yahoo.es",
  "outlook.es",
  "yahoo.com.br",
  "hotmail.com.br",
  "outlook.com.br",
  "proton.me",
  "protonmail.com",
] as const;

/**
 * Real mail domains that sit one edit away from a suggested one. Each is
 * taken as typed, never "corrected": `ymail.com` (Yahoo) and `mail.com` are
 * one letter from `gmail.com`, `me.com` and `mac.com` are Apple's own.
 */
const OTHER_REAL_DOMAINS = new Set([
  "ymail.com",
  "mail.com",
  "gmx.com",
  "gmx.net",
  "gmx.de",
  "me.com",
  "mac.com",
  "msn.com",
  "live.jp",
  "live.co.uk",
  "googlemail.com",
  "pm.me",
  "i.softbank.jp",
  "au.com",
  "uol.com.br",
  "bol.com.br",
]);

/**
 * Edit distance counting an insertion, a deletion, a substitution or a swap
 * of two neighbouring letters as one edit ("optimal string alignment"). The
 * swap matters here: `gmial.com` is one slip of the fingers, not two.
 */
function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = best;
    }
  }
  return d[a.length]![b.length]!;
}

/**
 * The address with its domain corrected, when the domain looks like a slip
 * on a large mail provider's (`gnail.com`, `gmail.con`, `gmial.com`,
 * `yahoo.co.pj`); otherwise `null`.
 *
 * Only a single edit is corrected, and only toward the providers in
 * `SUGGESTED_DOMAINS`, so the suggestion stays rare and is almost always
 * right; a mistake in the part before the @ cannot be caught this way at
 * all, which is why the sign-up code screen also shows the address it sent
 * to. The part before the @ is returned as typed.
 */
export function suggestEmailDomain(email: string): string | null {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return null;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1).toLowerCase();
  if (OTHER_REAL_DOMAINS.has(domain)) return null;
  if ((SUGGESTED_DOMAINS as readonly string[]).includes(domain)) return null;
  const match = SUGGESTED_DOMAINS.find(
    (known) => editDistance(domain, known) === 1,
  );
  return match ? `${local}@${match}` : null;
}
