import * as Speech from "expo-speech";

import { prepareAudioSessionForSpeech } from "./speech-recognizer";

/**
 * The system voice, cut down to what reading a move needs: say one line,
 * and be told when it is over.
 */
export type MoveSpeaker = {
  /**
   * Says `text` in `lang`, replacing anything still being said.
   * `onEnd` is called once, whether the line was finished, stopped or
   * failed: the caller only waits for the voice to be quiet.
   */
  speak: (text: string, lang: string, onEnd: () => void) => void;
  stop: () => void;
};

/**
 * The device's text-to-speech (`expo-speech`: AVSpeechSynthesizer on iOS,
 * the system TextToSpeech on Android).
 *
 * On iOS the voice speaks on the app's audio session, which is switched
 * to playback before each line (`prepareAudioSessionForSpeech` says why:
 * a session of the voice's own beside the recognizer's, still set up for
 * recording, was heard only some of the time).
 *
 * Android uses TextToSpeech and an utterance progress listener. There
 * is no shared audio-session switch. Recognition requests no exclusive
 * audio focus. The panel waits for AudioRecord teardown before speaking
 * and for onDone, onStopped or onError before opening the microphone.
 */
export const deviceMoveSpeaker: MoveSpeaker = {
  speak: (text, lang, onEnd) => {
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      onEnd();
    };
    void Speech.stop();
    const onAppSession = prepareAudioSessionForSpeech();
    Speech.speak(text, {
      language: lang,
      useApplicationAudioSession: onAppSession,
      onDone: end,
      onStopped: end,
      onError: end,
    });
  },
  stop: () => {
    void Speech.stop();
  },
};
