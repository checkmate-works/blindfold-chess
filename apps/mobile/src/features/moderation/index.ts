/**
 * Moderation (通報・ブロック): reporting another member to the moderators and
 * blocking them, from the screens that show other members, and the blocked
 * members list where a block is removed.
 *
 * Report and Block start from a "⋯" in four places: beside the name on a
 * member's profile, on another member's comment (under an announcement or on
 * a published game), and on the author line of a published game's page. The
 * rankings, a problem's author line, the lists of published games and the
 * notification rows have none; the name or the row leads to one of the four.
 *
 * A screen with a "⋯" renders `PlayerActionsSheet` for the member it was
 * tapped for, and `ModerationSnackbar` as the last child of its outermost
 * view, where the sheet's "Blocked <name>." and its Undo come up. A published
 * game's page closes when its author is blocked there, so the screens it can
 * close back to (the play tab, a member's profile and list of games, the
 * notifications) render the snackbar too, to show that notice.
 */
export { BlockedPlayersScreen } from "./BlockedPlayersScreen";
export { ModerationSnackbar } from "./ModerationSnackbar";
export {
  PlayerActionsSheet,
  type PlayerActionsSheetProps,
} from "./PlayerActionsSheet";
export type { ModeratedPlayer } from "./block-actions";
