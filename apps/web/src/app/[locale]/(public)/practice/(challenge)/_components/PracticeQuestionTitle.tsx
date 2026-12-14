import type { ReactNode } from 'react';

type Props = {
  children: ReactNode;
  className?: string;
};

/**
 * The question sentence over a practice's play area ("What are the
 * diagonals of e4?"), as the mobile app sets it: one centered medium-weight
 * line with no rule under it. `SectionTitle`'s rule divides sections of a
 * page; on a play screen it cut the question off from the square and the
 * input it asks about.
 */
export function PracticeQuestionTitle({ children, className = '' }: Props) {
  return (
    <h2 className={`text-base font-medium leading-normal text-foreground ${className}`}>
      {children}
    </h2>
  );
}
