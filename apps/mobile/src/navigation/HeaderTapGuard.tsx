import type { ReactNode } from "react";
import { ScrollToTopGuard } from "react-native-screens/experimental";

/**
 * Wraps a button in the native header so that pressing it does not also
 * scroll the screen under it back to the top.
 *
 * @description
 * Since iOS 27 on iPhone and iPadOS 26 on iPad, a tap anywhere in the
 * navigation bar scrolls the screen to its top, as a tap on the status bar
 * always has. The system's own bar buttons are left out of that because they
 * are `UIControl`s. React Native's `Pressable` is a plain view, so the system
 * takes a press on one for a tap on the bar and does both: turning the board
 * from the header, say, also threw away how far down the player had
 * scrolled.
 *
 * Every pressable put in `headerLeft` or `headerRight` goes through this.
 * `HeaderIconButton` and `CloseIconButton` bring it themselves; any other
 * button there has to be wrapped where it is used.
 *
 * `scrollsToTop={false}` on the scroll views was turned down: it would have
 * to be repeated on every screen with a header button, and it takes away the
 * tap on the status bar and on the bar's empty part, which players expect.
 *
 * The guard is react-native-screens' own workaround, and an experimental
 * export: a new version may rename or drop it. It draws nothing on Android
 * and the web, and does nothing on older iOS versions. It can go once
 * `Pressable` stops such taps itself
 * (Tracking: https://github.com/react/react-native/issues/56061).
 */
export function HeaderTapGuard({ children }: { children: ReactNode }) {
  return <ScrollToTopGuard>{children}</ScrollToTopGuard>;
}
