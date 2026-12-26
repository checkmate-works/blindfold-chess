import { Alert } from "react-native";
import type { TFunction } from "i18next";

/**
 * Asks before something the member wrote is deleted, with Cancel beside the
 * destructive button. `onConfirm` runs only on that button.
 */
export function confirmDelete(
  t: TFunction,
  question: {
    readonly title: string;
    readonly message: string;
    /** The destructive button. */
    readonly confirm: string;
  },
  onConfirm: () => void,
): void {
  Alert.alert(question.title, question.message, [
    { text: t("common.cancel"), style: "cancel" },
    { text: question.confirm, style: "destructive", onPress: onConfirm },
  ]);
}
