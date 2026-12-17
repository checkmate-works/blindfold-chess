import type { TFunction } from "i18next";

import type { VoiceUnavailableReason } from "./voice-availability";

/**
 * What the player is told for each reason voice input cannot be used, under
 * the title `voiceInput.unavailable.title`. `os` is `Platform.OS`.
 *
 * A reason learned by listening (`retryable`) says the microphone tries
 * again. On iOS it also names the usual cause the player can fix, Siri and
 * Dictation both switched off; the app cannot open that setting for them,
 * so the text points to the Settings app.
 */
export function voiceUnavailableMessage(
  t: TFunction,
  reason: VoiceUnavailableReason,
  retryable: boolean,
  os: string,
): string {
  switch (reason) {
    case "no-microphone":
      return t("voiceInput.unavailable.noMicrophone");
    case "os-too-old":
      return t("voiceInput.unavailable.osTooOld");
    case "no-recognition":
      if (!retryable) return t("voiceInput.unavailable.noRecognition");
      return os === "ios"
        ? t("voiceInput.unavailable.noRecognitionIos")
        : t("voiceInput.unavailable.noRecognitionRetry");
  }
}
