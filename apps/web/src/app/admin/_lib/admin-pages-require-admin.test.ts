/**
 * Regression guard: every page under `src/app/admin/` checks for an admin
 * itself, as its first statement.
 *
 * The admin layout makes the same check, but a layout does not protect the
 * pages below it: Next.js renders only the segments a navigation changes, and
 * a request states which layouts the client already holds, so a signed-in
 * non-admin can request a page segment on its own. These pages read every
 * member's account data through the service role, which bypasses RLS, so the
 * page-level call is the only thing between that request and the data.
 *
 * A page built by one of the slug-page factories is covered by the factory,
 * which is checked the same way.
 */
import fg from 'fast-glob';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ADMIN_DIR = join(__dirname, '..');

/** Factories whose returned component is a page's default export. */
const PAGE_FACTORIES: Record<string, string> = {
  createAdminSlugGroupListPage: '_components/AdminSlugGroupListPage.tsx',
  createAdminSlugDetailPage: '_components/AdminSlugDetailPage.tsx',
};

/**
 * The first statement of the component's body, given the source from the
 * component's `async function` keyword onwards.
 */
function firstStatementOfBody(fromFunction: string): string {
  const open = /\)(?:: [^\n{]+)? \{\n/.exec(fromFunction);
  if (!open) return '';
  return fromFunction
    .slice(open.index + open[0].length)
    .trimStart()
    .split('\n')[0];
}

function firstStatementOfComponent(source: string, start: RegExp): string | null {
  const match = start.exec(source);
  return match ? firstStatementOfBody(source.slice(match.index)) : null;
}

const pages = fg.sync('**/page.tsx', { cwd: ADMIN_DIR }).sort();

describe('admin pages check for an admin themselves', () => {
  it('finds the admin pages', () => {
    expect(pages.length).toBeGreaterThan(20);
  });

  it.each(pages)('%s', (page) => {
    const source = readFileSync(join(ADMIN_DIR, page), 'utf8');

    const own = firstStatementOfComponent(source, /^export default async function \w+\(/m);
    if (own !== null) {
      expect(own).toBe('await requireAdminPage();');
      return;
    }

    const factory = /^export default (\w+)\(/m.exec(source)?.[1];
    expect(Object.keys(PAGE_FACTORIES)).toContain(factory);
  });

  it.each(Object.entries(PAGE_FACTORIES))('%s', (factory, file) => {
    const source = readFileSync(join(ADMIN_DIR, file), 'utf8');
    const first = firstStatementOfComponent(source, /return async function \w+\(/);
    expect(first).toBe('await requireAdminPage();');
  });
});
