import type { IoniconsIconName } from "@react-native-vector-icons/ionicons";

/**
 * The one mark for "this opens outside the app": a box with an arrow out of
 * it, at the trailing edge of a row (`ListRow`'s `accessory="external"`),
 * after the words of a text link (`ExternalTextLink`), or as a button's
 * icon (its trailing icon when the leading one is the site's logo, as on
 * "Analyze on Lichess"). Every control that hands the player to a browser — the system
 * browser or the in-app one over the screen — carries it, and nothing else
 * does, so the player can tell before tapping that they are about to leave
 * the app's own screens. A control that opens one of the app's screens
 * never uses it, even when the page also exists on the web.
 */
export const EXTERNAL_LINK_ICON = "open-outline" satisfies IoniconsIconName;
