import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import type { EditRequestAction } from "@blindfold-chess/features/mobile-api";

/** The words of the question asked before one action. */
export type EditRequestConfirmWords = {
  readonly title: string;
  readonly message: string;
  readonly confirm: string;
};

/**
 * Answering an edit request from a list of them: asks first, sends the
 * answer, and reads the list again.
 *
 * Accepting writes into what the request is for, which the next reader sees;
 * rejecting and withdrawing end the request. None can be taken back, so each
 * asks first, and the question says what it costs (`confirmWords`). Accept is
 * the plain button of the question and the other two the destructive one.
 *
 * One request is answered at a time (`busyId`); a list disables its other
 * buttons meanwhile. A failure is said in an alert (`errorMessage` turns the
 * code into words), and the list is read again either way: after
 * `alreadyResolved` the request is no longer there to answer. An answer that
 * arrives after the player has left the screen shows nothing.
 */
export function useResolveEditRequest({
  send,
  confirmWords,
  errorMessage,
  reload,
}: {
  send: (
    requestId: string,
    action: EditRequestAction,
  ) => Promise<{ readonly error: string } | { readonly ok: true }>;
  confirmWords: (action: EditRequestAction) => EditRequestConfirmWords;
  errorMessage: (code: string) => string;
  reload: () => void;
}): {
  busyId: string | null;
  resolve: (requestId: string, action: EditRequestAction) => void;
} {
  const { t } = useTranslation();
  const [busyId, setBusyId] = useState<string | null>(null);
  const active = useRef(true);
  useFocusEffect(
    useCallback(() => {
      active.current = true;
      return () => {
        active.current = false;
      };
    }, []),
  );

  const resolve = (requestId: string, action: EditRequestAction) => {
    if (busyId !== null) return;
    const words = confirmWords(action);
    Alert.alert(words.title, words.message, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: words.confirm,
        style: action === "accept" ? "default" : "destructive",
        onPress: () => {
          setBusyId(requestId);
          void send(requestId, action).then((result) => {
            // Before the check: the screen stays mounted under the one the
            // player went to, and would come back with its buttons off.
            setBusyId(null);
            if (!active.current) return;
            if ("error" in result) Alert.alert(errorMessage(result.error));
            reload();
          });
        },
      },
    ]);
  };

  return { busyId, resolve };
}
