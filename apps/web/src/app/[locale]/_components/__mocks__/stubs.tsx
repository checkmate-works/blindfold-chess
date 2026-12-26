import type { ReactNode } from 'react';

/** JSX half of the `@/app/[locale]/_components` manual mock; see `./index.ts`. */

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2>{children}</h2>;
}

export function PagePanel({ children }: { children: ReactNode }) {
  return <div>{children}</div>;
}
