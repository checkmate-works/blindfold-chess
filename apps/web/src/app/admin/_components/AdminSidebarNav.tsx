'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type AdminNavLink = { href: string; label: string };
export type AdminNavGroup = { heading?: string; links: AdminNavLink[] };

/**
 * Admin sidebar navigation. Renders grouped sections and highlights the active
 * link based on the current path, giving the sidebar a "you are here" anchor
 * that complements the per-page breadcrumb (sidebar = where you can go; the
 * AdminPageHeader breadcrumb = where you are / how to go up).
 *
 * Client component: active-state detection needs `usePathname`. Link labels are
 * resolved server-side (in layout.tsx) and passed down, keeping i18n on the
 * server; group headings are plain English by the admin English-only convention.
 */
export function AdminSidebarNav({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname();

  // A link is active on its own page and on any descendant (e.g. /admin/users
  // stays active on /admin/users/[id]). When a descendant has a link of its
  // own (/admin/users/stats under /admin/users), only the most specific match
  // lights up, so exactly one entry ever reads as "you are here". The
  // dashboard root isn't highlighted for every /admin/* route: besides itself
  // it covers only /admin/kpi/*, the pages reached from it.
  const covers = (href: string) =>
    href === '/admin'
      ? pathname === '/admin' || pathname.startsWith('/admin/kpi/')
      : pathname === href || pathname.startsWith(`${href}/`);
  const activeHref = groups
    .flatMap((group) => group.links)
    .filter((link) => covers(link.href))
    .reduce<string | null>(
      (best, link) => (best === null || link.href.length > best.length ? link.href : best),
      null
    );
  const isActive = (href: string) => href === activeHref;

  return (
    <nav className="space-y-6">
      {groups.map((group, groupIndex) => (
        <div key={group.heading ?? groupIndex} className="space-y-1">
          {group.heading && (
            <div className="px-3 mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {group.heading}
            </div>
          )}
          {group.links.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`block rounded-md border-l-4 px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-secondary ${
                  active
                    ? 'border-primary bg-primary font-semibold text-primary-foreground'
                    : 'border-transparent text-secondary-foreground hover:bg-accent'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
