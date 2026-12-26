import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import { useRouter } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { showAuthPrompt } from "../account/auth-prompt";
import type { LikeState, LikeWriteResult } from "./likes-api";

/** A like that a list draws with its row: whose it is, and its state now. */
export type LikableRow = LikeState & { readonly id: string };

/** Presses the heart of one row; see {@link useLikePress}. */
export type LikePress = (
  row: LikableRow,
  send: (want: boolean) => Promise<LikeWriteResult>,
  setLike: (liked: boolean, likeCount: number) => void,
) => void;

/**
 * Says why a like was not taken: a player who may not like yet (signed out,
 * or without a username) gets the prompt for it, anyone else the one alert.
 */
export function showLikeFailure(
  failure: Extract<LikeWriteResult, string>,
  t: TFunction,
  router: ReturnType<typeof useRouter>,
): void {
  if (failure === "signedOut") showAuthPrompt("signedOut", t, router);
  else if (failure === "profileRequired") showAuthPrompt("username", t, router);
  else Alert.alert(t("likes.failed"));
}

/**
 * The press of the hearts a screen draws in its rows (posts, comments,
 * timeline items), whose likes came with the rows themselves.
 *
 * The row changes at once through `setLike` and is put right from the
 * server's answer; a failure puts it back and says so. These likes' routes
 * have no toggle, so `send` is told which way the press goes: away from the
 * heart that was drawn. A second press on the same row waits for the first
 * one's answer.
 *
 * A like with a button of its own on a page reads its own state and is
 * `useLike`'s.
 */
export function useLikePress(): LikePress {
  const { t } = useTranslation();
  const router = useRouter();
  const inFlight = useRef(new Set<string>());

  return useCallback(
    ({ id, liked, likeCount }, send, setLike) => {
      if (inFlight.current.has(id)) return;
      inFlight.current.add(id);
      const want = !liked;
      setLike(want, Math.max(0, likeCount + (want ? 1 : -1)));
      void send(want).then((result) => {
        inFlight.current.delete(id);
        if (typeof result !== "string") {
          setLike(result.liked, result.likeCount);
          return;
        }
        setLike(liked, likeCount);
        showLikeFailure(result, t, router);
      });
    },
    [t, router],
  );
}
