import type { ReactNode } from "react";

import { MODULE_HELP_PAGES } from "./module-help-pages";
import type { SheetPage } from "./PagedSheet";

/**
 * The pages that say what the module is, which a setup screen with
 * `howToPlayOnSetup` already shows: the web's how-to-play text, or, for a
 * module the web gives no help at all (algebraic notation), the generated
 * "about" page — the module's one-line description, which says less than
 * the how-to-play section and demo that setup screen opens with.
 */
const SETUP_PAGES: ReadonlySet<string> = new Set(["howToPlay", "about"]);

/**
 * The help sheet's pages for a module: its generated pages, less the
 * how-to-play (or about) page when the setup screen already shows that
 * text. Empty when nothing is left, and the setup screen then shows no help
 * button — a sheet that only repeats the screen under it is not worth a tap.
 */
export function helpPagesFor(
  moduleKey: string,
  howToPlayOnSetup: boolean,
): readonly string[] {
  const pages = MODULE_HELP_PAGES[moduleKey] ?? [];
  return howToPlayOnSetup
    ? pages.filter((page) => !SETUP_PAGES.has(page))
    : pages;
}

/**
 * A picture per help page, by page name (`moduleHelp.<moduleKey>.<page>`):
 * the module's own board or keypad, drawn the way the run draws it. A page
 * without one is text alone.
 *
 * The web's tutorial steps each draw a board under the text; text alone
 * tells a player what to do but not what it looks like, so a module hands
 * its pages pictures built from the same components its run uses.
 */
export type HelpVisuals = Readonly<Partial<Record<string, ReactNode>>>;

/**
 * A module's help pages (`helpPagesFor`) as `PagedSheet` pages: how to play
 * (unless the setup screen shows it) and the web tutorial's explanation
 * steps. The texts are the web's (copied by `scripts/port-help-texts.py`);
 * the web shows them as a spotlight tour on the module page and a separate
 * tutorial page, neither of which has a native counterpart, so both become
 * pages of the sheet.
 *
 * moduleHelp.<moduleKey>.<page>.title / .body: generated keys, see scripts/port-help-texts.py
 */
export function moduleHelpSheetPages(
  t: (key: string) => string,
  moduleKey: string,
  pages: readonly string[],
  visuals?: HelpVisuals,
): SheetPage[] {
  return pages.map((page) => ({
    key: `${moduleKey}.${page}`,
    title: t(`moduleHelp.${moduleKey}.${page}.title`),
    body: t(`moduleHelp.${moduleKey}.${page}.body`),
    visual: visuals?.[page],
  }));
}
