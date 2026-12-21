import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { showAuthPrompt } from "../account/auth-prompt";
import {
  fetchLikeState,
  likePath,
  toggleLike,
  type LikeState,
  type LikeTarget,
} from "./likes-api";

export type UseLike = {
  /**
   * False in a build without accounts, where nobody could like anything:
   * the caller draws no button at all.
   */
  available: boolean;
  /**
   * True while the viewer's own like is not known: until the sign-in state
   * is, and for a signed-in viewer until their first read answers, either
   * way. Signed out it is known at once: nobody signed out has liked
   * anything here. A caller that words itself by it (the result's "Liked")
   * waits on it rather than saying "Like" first and then changing its mind,
   * and takes no press before it, which would flip a like nobody can see.
   */
  loading: boolean;
  /** The viewer's own like; false once known not to be, or if the read failed. */
  liked: boolean;
  /**
   * The total: the newest read's, else the one the page came with; undefined
   * while neither has it.
   */
  count: number | undefined;
  /** `count` is undefined because a read that would bring it is under way. */
  countLoading: boolean;
  pending: boolean;
  press: () => void;
};

/**
 * One like button's state and its press — the web's `useLikeToggle`. A
 * player who cannot like yet (signed out, or no username) gets the sign-in
 * prompt instead of a request; anyone else sees the heart change at once
 * and the server's count when it answers, or the old state back if the
 * request fails.
 *
 * `pageCount` is the count the content's own page came with
 * (`MobileLikeCount`), so the heart shows it from the first frame. With it a
 * signed-out viewer needs no read at all; a signed-in one still reads the
 * like's route for their own like. Without it (a result screen, which shows
 * no count, or an older server) the read brings the count too.
 *
 * The state is read again whenever the viewer changes, so signing in from
 * the prompt shows that account's own like on return, and whenever the
 * screen regains the focus.
 */
export function useLike(target: LikeTarget, pageCount?: number): UseLike {
  const { t } = useTranslation();
  const router = useRouter();
  const auth = useAuth();
  const [state, setState] = useState<LikeState | undefined>(undefined);
  const [pending, setPending] = useState(false);
  // The first read for the current viewer has not answered (or not started).
  const [firstRead, setFirstRead] = useState(true);
  const path = likePath(target);
  const targetRef = useRef(target);
  targetRef.current = target;

  const ready = auth.status === "signedIn" || auth.status === "signedOut";
  const signedIn = auth.status === "signedIn";
  const viewer = signedIn ? (auth.email ?? "signedIn") : auth.status;
  // Signed out, the like is not the viewer's whoever reads; with the page's
  // count as well there is nothing left to ask.
  const needsRead = signedIn || pageCount === undefined;

  // Read on every focus, not once: the same like has a button on the
  // problem's page and on its result screen, and the page under the result
  // must not keep the state it read before the result changed it. Only the
  // first read for a viewer is waited on; a later one swaps the state in
  // quietly, and is dropped while a press is in flight, whose own answer is
  // the newer one.
  const loadedFor = useRef<string | null>(null);
  const pendingRef = useRef(false);
  pendingRef.current = pending;
  useFocusEffect(
    useCallback(() => {
      if (!ready || !needsRead) return;
      let cancelled = false;
      const request = `${path}|${viewer}`;
      const first = loadedFor.current !== request;
      if (first) setFirstRead(true);
      void fetchLikeState(targetRef.current, signedIn).then((result) => {
        if (cancelled) return;
        if (first) {
          loadedFor.current = request;
          setState(result === "failed" ? undefined : result);
          setFirstRead(false);
        } else if (result !== "failed" && !pendingRef.current) {
          setState(result);
        }
      });
      return () => {
        cancelled = true;
      };
    }, [path, ready, needsRead, signedIn, viewer]),
  );

  const press = useCallback(() => {
    // Before a signed-in viewer's own like is known, a press would flip a
    // like they cannot see; the buttons take none then either.
    if (pending || (signedIn && firstRead)) return;
    if (auth.status === "signedOut") {
      showAuthPrompt("signedOut", t, router);
      return;
    }
    if (auth.status !== "signedIn") return;
    if (auth.account?.username === null) {
      showAuthPrompt("username", t, router);
      return;
    }
    const before = state;
    if (before) {
      setState({
        liked: !before.liked,
        likeCount: Math.max(0, before.likeCount + (before.liked ? -1 : 1)),
      });
    }
    setPending(true);
    void toggleLike(targetRef.current).then((result) => {
      setPending(false);
      if (typeof result !== "string") {
        setState(result);
        return;
      }
      setState(before);
      if (result === "signedOut") showAuthPrompt("signedOut", t, router);
      else if (result === "profileRequired") {
        showAuthPrompt("username", t, router);
      } else Alert.alert(t("likes.failed"));
    });
  }, [pending, signedIn, firstRead, auth.status, auth.account, state, t, router]);

  const count = state?.likeCount ?? pageCount;
  return {
    available: auth.status !== "unavailable",
    loading: !ready || (signedIn && firstRead),
    // A signed-out read (the page brought no count) answers `liked: false`;
    // a state kept from an account signed out since is not this viewer's.
    liked: signedIn && (state?.liked ?? false),
    count,
    countLoading: count === undefined && (!ready || (needsRead && firstRead)),
    pending,
    press,
  };
}
