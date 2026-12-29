import type { ComponentProps } from 'react';

import { Link } from '@/i18n/routing';

import { LIST_CREATE_TRIGGER_CLASSES, ListCreateTriggerContent } from './ListCreateTrigger';

/** The create control of a list whose form opens at once. */
export function ListCreateLink({
  href,
  locale,
  label,
  text,
  tourId,
}: Pick<ComponentProps<typeof Link>, 'href' | 'locale'> & {
  /** Names the control, e.g. "Create Puzzle". */
  label: string;
  /** The word on it where there is room for one. */
  text: string;
  /** Its `data-tour-id`: a floating control leaves a wrapper empty, so the
   * help tour has to point at the control itself. */
  tourId: string;
}) {
  return (
    <Link
      href={href}
      locale={locale}
      aria-label={label}
      data-tour-id={tourId}
      className={LIST_CREATE_TRIGGER_CLASSES}
    >
      <ListCreateTriggerContent text={text} />
    </Link>
  );
}
