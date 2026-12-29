import type { IconType } from 'react-icons';
import { FaPlus } from 'react-icons/fa';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

/**
 * The look of the control that adds to what a list shows (puzzles, position
 * memory, chunks, kata, games). A plain link is `ListCreateLink`; a control that does
 * something else first wears these classes itself (`CreateProblemChooser`).
 *
 * @description
 * Below `md`, where the tab bar is shown, it is the app's floating "+": a 56px
 * circle 16px from the right edge, over the tab bar (4.25rem clears the bar, as
 * the consent banner does). It stays under the bar, the toasts and the banner
 * (`z-30`), which may cover it for as long as they are up.
 *
 * From `md` on it is a small button at the right end of the list's heading, or
 * of its tab row where it has no heading (games), so its parent must be
 * `relative` and as wide as that heading or row.
 *
 * The phone shows no word, so whoever uses this names the control with
 * `aria-label`.
 */
export const LIST_CREATE_TRIGGER_CLASSES = `flex cursor-pointer items-center justify-center gap-2 bg-primary font-medium text-primary-foreground transition-colors hover:bg-primary/90 max-md:fixed max-md:bottom-[calc(env(safe-area-inset-bottom)+4.25rem)] max-md:right-4 max-md:z-30 max-md:size-14 max-md:rounded-full max-md:shadow-lg md:absolute md:bottom-2 md:right-0 md:rounded-md md:px-4 md:py-2 md:text-sm ${FOCUS_RING_CLASSES}`;

/**
 * What stands in the control: the "+", and from `md` on a word after it.
 * `icon` replaces the "+" where the control adds something that already exists
 * rather than starting a new one (publishing a finished game).
 */
export function ListCreateTriggerContent({
  text,
  icon: Icon = FaPlus,
}: {
  text: string;
  icon?: IconType;
}) {
  return (
    <>
      <Icon aria-hidden className="size-5 md:size-3" />
      <span className="max-md:hidden">{text}</span>
    </>
  );
}
