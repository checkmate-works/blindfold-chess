import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";

import {
  memberFollowErrorKey,
  setMemberFollow,
  type MemberProfile,
} from "./member-profile-api";

export type MemberFollow = {
  /**
   * What the button shows. `null` while there is no profile, and for one
   * whose server did not say: there is then no button to draw.
   */
  following: boolean | null;
  /** Follows, or stops following: the opposite of what is shown. */
  press: () => void;
  /** Shows the member as not followed, after a block cut the follow. */
  clear: () => void;
};

/**
 * Whether the viewer follows the member of `profile`, and the press that
 * changes it.
 *
 * The state starts from what the profile came with and is kept per member.
 * It belongs to the screen rather than to the button or the profile's body:
 * blocking takes those off the screen, and mounted again by Undo they would
 * start over from the `following: true` the profile was fetched with.
 *
 * A press shows the new state at once and asks the server for the opposite
 * of what was drawn, so the player gets what the button offered even when
 * the follow was changed on another device since. The server's answer
 * settles it; a failure puts the state before the press back and says why
 * in an alert, as a failed like does.
 *
 * A press while a request is on its way is ignored: two requests in flight
 * could reach the server in the other order and leave the wrong one last.
 * Nothing is greyed out meanwhile, because the button already shows the
 * outcome and a flash of "disabled" on every press would read as a fault.
 *
 * `clear` is for a block: the server then deletes the follows between the
 * two members in both directions, and lifting the block does not bring them
 * back. The answer to a press still under way at that moment is dropped,
 * whichever it is, since it speaks of the time before the block. An unknown
 * state stays unknown: a server that cannot say it has no follow route
 * either, and `false` would draw a button that can only fail.
 */
export function useMemberFollow(profile: MemberProfile | null): MemberFollow {
  const { t } = useTranslation();
  const userId = profile?.userId ?? null;
  const username = profile?.username ?? null;
  const [state, setState] = useState({
    userId,
    following: profile?.following ?? null,
  });
  // Set while rendering, not in an effect, so that the profile's first frame
  // already has its button and nothing below it moves.
  if (state.userId !== userId) {
    setState({ userId, following: profile?.following ?? null });
  }
  const { following } = state;

  const request = useRef<{ userId: string; dropped: boolean } | null>(null);

  const press = useCallback(() => {
    if (userId === null || username === null || following === null) return;
    if (request.current?.userId === userId) return;
    const before = following;
    const show = (next: boolean) =>
      setState((s) => (s.userId === userId ? { userId, following: next } : s));
    const sent = { userId, dropped: false };
    request.current = sent;
    show(!before);
    void setMemberFollow(username, !before).then((result) => {
      if (request.current === sent) request.current = null;
      if (sent.dropped) return;
      if ("error" in result) {
        show(before);
        Alert.alert(t(memberFollowErrorKey(result.error)));
        return;
      }
      show(result.following);
    });
  }, [userId, username, following, t]);

  const clear = useCallback(() => {
    if (request.current) request.current.dropped = true;
    setState((s) => (s.following === null ? s : { ...s, following: false }));
  }, []);

  return { following, press, clear };
}
