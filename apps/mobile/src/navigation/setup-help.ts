/**
 * The search params that open a practice setup screen with its help sheet
 * up on the module's own pages: `/practice/<route>?help=1`. A link that
 * means a module's tutorial (a guide's link card) uses it, since the sheet
 * holds the web tutorial's explanation steps.
 */
export const SETUP_HELP_PARAM = { help: "1" } as const;

/**
 * The same, opened on the sheet's first page, the walk through the setup
 * screen itself: `/practice/<route>?help=tour`. The introduction uses it
 * for the practice a new player picked, who has not seen a setup screen
 * yet.
 */
export const SETUP_TOUR_PARAM = { help: "tour" } as const;
