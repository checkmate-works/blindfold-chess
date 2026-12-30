/**
 * Regression guard: the pages that require a signed-in member keep the call
 * that turns a guest away.
 *
 * `getAuthenticatedUser()` redirects a guest to sign-in (its own behaviour is
 * pinned in `src/lib/get-authenticated-user.test.ts`). What can silently go
 * wrong is a page losing the call, or a new page never getting one, so the
 * page sources are read here.
 *
 * Two groups, with different rules:
 *
 * - `(protected)/` (mypage). Every page makes the call itself, or through a
 *   helper listed below. The layouts above make it too, but a layout is not
 *   an access check for the pages under it: Next.js renders only the segments
 *   a navigation changes, and the request names the layouts the client claims
 *   to hold already, so a page segment can be requested on its own. A page
 *   that reads nothing about the member on the server may leave the call out,
 *   and is then listed with the reason.
 * - `(public)/`. Most pages are open to guests, and a few gate themselves.
 *   Nothing in the tree marks which, so those pages are listed, and the list
 *   is compared with the pages that actually make the call. For these pages
 *   it is the only gate: the proxy guards `/mypage` and nothing else.
 */
import fg from 'fast-glob';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const LOCALE_DIR = join(__dirname, '..');
const PROTECTED_DIR = join(LOCALE_DIR, '(protected)');
const PUBLIC_DIR = join(LOCALE_DIR, '(public)');

const GATE_CALL = 'getAuthenticatedUser()';

/**
 * Helpers that make the call for the page using them, by the text that shows
 * a page uses one. The key is the helper's file, relative to `[locale]/`.
 */
const GATING_HELPERS: Record<string, string> = {
  '(protected)/mypage/(confirmed)/_lib/create-topic-post-list-page.tsx':
    'createMypageTopicPostListPage(',
  '(protected)/mypage/(confirmed)/problems/_lib/createMyProblemsPage.tsx': 'createMyProblemsPage(',
  '(public)/chunks/[slug]/_lib/load-editable-chunk.ts': 'loadEditableChunk(',
  '(public)/practice/(free-play)/_lib/create-position-route-pages.tsx': 'createPositionEditPage(',
  '(public)/practice/(free-play)/puzzle/_lib/create-puzzle-edit-part-page.tsx':
    'createPuzzleEditPartPage(',
};

/**
 * Mypage pages that leave the gate to the layouts above them, which is safe
 * only while the page's server render reads nothing about the member.
 */
const PROTECTED_PAGES_WITHOUT_OWN_GATE: Record<string, string> = {
  'mypage/(confirmed)/challenges/page.tsx':
    'renders a client dashboard; the records are read by Server Actions that authenticate',
  'mypage/(confirmed)/problems/page.tsx': 'two links, the same for every member',
  'mypage/(provisional)/setup-username/page.tsx':
    'an empty form; the Server Action it posts to authenticates',
};

/** Pages under `(public)/` that only a signed-in member may open. */
const PUBLIC_PAGES_REQUIRING_SIGN_IN = [
  'chunks/[slug]/edit/page.tsx',
  'chunks/[slug]/edit/preview/page.tsx',
  'chunks/new/preview/page.tsx',
  'practice/(free-play)/position-memory/[id]/edit/page.tsx',
  'practice/(free-play)/position-memory/new/details/page.tsx',
  'practice/(free-play)/puzzle/[id]/edit/page.tsx',
  'practice/(free-play)/puzzle/[id]/edit/position/page.tsx',
  'practice/(free-play)/puzzle/[id]/edit/solution/page.tsx',
  'practice/(free-play)/puzzle/new/details/page.tsx',
  'repertoires/new/page.tsx',
  'report/page.tsx',
];

function gatesItself(dir: string, page: string): boolean {
  const source = readFileSync(join(dir, page), 'utf8');
  return (
    source.includes(GATE_CALL) || Object.values(GATING_HELPERS).some((use) => source.includes(use))
  );
}

const protectedPages = fg.sync('**/page.tsx', { cwd: PROTECTED_DIR }).sort();
const publicPages = fg.sync('**/page.tsx', { cwd: PUBLIC_DIR }).sort();

describe('helpers that gate a page for it', () => {
  it.each(Object.keys(GATING_HELPERS))('%s turns a guest away', (helper) => {
    expect(readFileSync(join(LOCALE_DIR, helper), 'utf8')).toContain(GATE_CALL);
  });
});

describe('mypage pages turn a guest away themselves', () => {
  it('finds the mypage pages', () => {
    expect(protectedPages.length).toBeGreaterThanOrEqual(20);
  });

  it.each(protectedPages)('%s', (page) => {
    if (page in PROTECTED_PAGES_WITHOUT_OWN_GATE) return;
    expect(
      gatesItself(PROTECTED_DIR, page),
      `${page} must call getAuthenticatedUser() (or, if its server render reads nothing ` +
        'about the member, be listed in PROTECTED_PAGES_WITHOUT_OWN_GATE with the reason)'
    ).toBe(true);
  });

  // A listed page that has since gained the call no longer needs the entry,
  // and one that was moved or deleted would otherwise stay listed forever.
  it.each(Object.keys(PROTECTED_PAGES_WITHOUT_OWN_GATE))(
    '%s is still a page without its own gate',
    (page) => {
      expect(protectedPages).toContain(page);
      expect(gatesItself(PROTECTED_DIR, page)).toBe(false);
    }
  );

  // The proxy's guard is a path prefix. A protected page outside `/mypage`
  // would have no proxy guard, and the return-to-this-page redirect with it.
  it.each(protectedPages)('%s is served under /mypage', (page) => {
    expect(page.startsWith('mypage/')).toBe(true);
  });
});

describe('pages outside mypage that require sign-in', () => {
  it('are exactly the listed ones', () => {
    // A page missing from the right-hand side lost its gate; restore the call.
    // An extra one is a new gated page; add it to the list.
    expect(publicPages.filter((page) => gatesItself(PUBLIC_DIR, page))).toEqual(
      [...PUBLIC_PAGES_REQUIRING_SIGN_IN].sort()
    );
  });
});
