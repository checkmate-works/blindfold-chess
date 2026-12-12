import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import { Snackbar } from "../../components/Snackbar";
import {
  getModerationNotice,
  subscribeModerationNotice,
  takeModerationNotice,
  type ModerationNotice,
} from "./moderation-notice";

/**
 * The snackbar of a block or an unblock: "Blocked <name>." / "Unblocked
 * <name>." with Undo, or the words of a failure.
 *
 * Render it on every screen that shows `PlayerActionsSheet` or unblocks, as
 * the last child of the screen's outermost view (see `Snackbar`). The sheet
 * cannot draw it: the native sheet covers the screen's bottom edge while it
 * is up, and it closes as the block is done. Only the focused screen takes a
 * notice, so of two screens mounted under one another only the top one shows
 * it, and leaving the screen takes the snackbar away with it.
 */
export function ModerationSnackbar() {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const pending = useSyncExternalStore(
    subscribeModerationNotice,
    getModerationNotice,
  );
  const [shown, setShown] = useState<ModerationNotice | null>(null);

  useEffect(() => {
    if (!focused) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the focus comes from a navigation callback, not from render; the same shape as ScreenNoticeSnackbar
      setShown(null);
      return;
    }
    if (!pending) return;
    const notice = takeModerationNotice();
    if (notice) setShown(notice);
  }, [focused, pending]);

  if (!shown) return null;
  const key = `${shown.kind}:${shown.postedAt}`;
  const onDismiss = () => setShown(null);

  if (shown.kind === "failed") {
    return (
      <Snackbar key={key} message={t(shown.errorKey)} onDismiss={onDismiss} />
    );
  }
  return (
    <Snackbar
      key={key}
      // moderation.{blocked,unblocked}
      message={t(`moderation.${shown.kind}`, { name: shown.name })}
      actionLabel={t("moderation.undo")}
      onAction={shown.undo}
      onDismiss={onDismiss}
    />
  );
}
