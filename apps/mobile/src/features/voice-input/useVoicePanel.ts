import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { findSupportedLocale } from "@blindfold-chess/features/locale";
import { getLegalMoves } from "@blindfold-chess/features/chess-core";
import * as Localization from "expo-localization";
import {
  spokenAttemptText,
  spokenMoveText,
} from "@blindfold-chess/features/ai-game/spoken-move";
import type { AlgebraicNotation } from "@blindfold-chess/types";

import { deviceMoveSpeaker, type MoveSpeaker } from "./move-speaker";
import type { SpeechRecognizer } from "./speech-recognizer";
import {
  recognitionLanguage,
  useVoiceMoveInput,
  type VoiceNotice,
} from "./useVoiceMoveInput";

/**
 * What the voice panel says it is doing:
 *
 * - `starting`: waiting for permission, the language model or native readiness.
 * - `listening`: the microphone is open. `retry` is what the previous try
 *   in this position was told, while it listens again. `heard` is what
 *   the recognizer has written of the words being said.
 * - `speaking`: a move or prompt is being read aloud (`text`).
 * - `waiting`: not the player's turn; listening starts when it is.
 * - `confirm`: `move` was heard and waits in the field for the submit key
 *   (spoken moves are not played at once, or this one was not heard
 *   clearly enough to play).
 * - `paused`: nothing is listened to until the microphone is pressed:
 *   the player stopped it, or `notice` is why it stopped by itself.
 */
export type VoicePanelStatus =
  | { kind: "starting" }
  | { kind: "listening"; retry?: VoiceNotice; heard?: string }
  | { kind: "speaking"; text: string; source?: "own" | "guide" }
  | { kind: "waiting" }
  | { kind: "confirm"; move: AlgebraicNotation }
  | { kind: "paused"; notice?: VoiceNotice };

/**
 * Why listening stopped by itself in this position. `move` is a move left
 * in the field for the player to send; `stopped` is the player's own
 * press of the microphone.
 */
type Hold =
  | { kind: "notice"; notice: VoiceNotice }
  | { kind: "move"; move: AlgebraicNotation }
  | { kind: "stopped" };

/**
 * A notice after which the microphone opens again by itself: something was
 * said but read as no move, as one that cannot be played, or as more than
 * one, so the player only has to say a move again. A move the screen
 * refused (`incorrect-move`: a puzzle's or a replayed game's wrong move)
 * joins them: the position did not change, so without this the microphone
 * would stay closed after the move it sent, and riding this path the
 * panel's `retry` line, the spoken guide and the dock's message need
 * nothing of their own. Hearing nothing, or anything the device refused,
 * stops instead, so a quiet room or a missing permission does not keep
 * the microphone cycling.
 */
const listensAgainAfter = (notice: VoiceNotice) =>
  notice.kind === "not-recognized" ||
  notice.kind === "illegal-move" ||
  notice.kind === "ambiguous" ||
  notice.kind === "incorrect-move";

type Options = {
  /** Whether the voice panel is open. Closed, nothing listens or speaks. */
  open: boolean;
  fen: string;
  /** Whether the player may enter a move now. */
  enabled: boolean;
  /**
   * Whether the microphone is kept closed for now, while the voice still
   * reads the opponent's move: the help is up, whose examples a player may
   * read aloud.
   */
  suspended?: boolean;
  /** Whether a recognized move is played at once (`autoSubmit`). */
  autoSubmit: boolean;
  /**
   * Whether the opponent's move is read aloud (`speakAiMoves`). The props
   * about the opponent keep the "AI" of the stored setting's name,
   * `speakAiMoves`, though the opponent may also be a puzzle's reply or a
   * replayed game's move played by itself.
   */
  speakAiMoves: boolean;
  spokenGuidance?: boolean;
  speakOwnMoves?: boolean;
  ply?: number;
  ownMove?: string | null;
  /**
   * Bumps once per move the opponent makes: the AI's reply, a puzzle's
   * reply, or a replayed game's move played by itself.
   */
  aiMoveSignal: number;
  /** The opponent's latest move, in SAN. */
  aiMove: string | null;
  /**
   * A move to play now. `false` says the screen refused it (a puzzle's
   * wrong move): the position stays, so listening starts again. Anything
   * else is taken as played.
   *
   * @description
   * A puzzle and a replayed game have moves that are legal but not the
   * one asked for, and those leave `fen` as it was. The panel stops
   * listening when it sends a move, waiting for the new position, so
   * without this answer it would wait there for good. The refused move is
   * treated as the notice `incorrect-move` (`listensAgainAfter`). An AI
   * game plays every legal move, so it never answers `false`; returning
   * nothing keeps the old behaviour.
   */
  onMove: (san: AlgebraicNotation) => boolean | void;
  /** A move to put in the field and leave for the player to send. */
  onHeardMove: (san: AlgebraicNotation) => void;
  /**
   * Told when a session ends `unavailable`: the device refused to recognize
   * the language on the device. The panel still holds on that notice as
   * before; the screen records it (`reportVoiceUnavailable`) and shows why
   * in place of the panel.
   */
  onUnavailable?: () => void;
  /** For tests; the device's own otherwise. */
  recognizer?: SpeechRecognizer | null;
  speaker?: MoveSpeaker;
};

/**
 * The voice panel's turn-taking (音声パネルの聞き取りと読み上げ): while it is
 * open, the game is played by ear.
 *
 * @description
 * On the player's turn the microphone opens by itself. A failed segment
 * leaves it open. If the service also ends that session, it reopens
 * after a short pause. The opponent's move (the AI's reply, a puzzle's
 * reply, or a replayed game's move played by itself) is read aloud in
 * English (`speakAiMoves`), and listening waits until the voice is done, so the
 * recognizer never writes down the app's own voice. A recognized move is
 * played at once, or with `autoSubmit` off put in the field and listening
 * stops until the player sends it or presses the microphone to say it
 * again. A move the recognizer may have got wrong (`onUnsureMove`) waits
 * in the field whatever `autoSubmit` says: a move played in a game stays
 * played. A move played at once that the screen refuses (`onMove` answers
 * `false`) is told as `incorrect-move`, and listening starts again in the
 * same position.
 *
 * Listening stops by itself when nothing was heard or the device refused
 * (`listensAgainAfter`), and whenever the player presses the microphone;
 * pressing it again starts over. A new position clears all of that: the
 * next turn listens again. `suspended` closes the microphone without any
 * of that: listening picks up where it was once it is lifted.
 */
export function useVoicePanel({
  open,
  fen,
  enabled,
  suspended = false,
  autoSubmit,
  speakAiMoves,
  spokenGuidance = false,
  speakOwnMoves = false,
  ply = 0,
  ownMove = null,
  aiMoveSignal,
  aiMove,
  onMove,
  onHeardMove,
  onUnavailable,
  recognizer,
  speaker = deviceMoveSpeaker,
}: Options) {
  const [hold, setHold] = useState<{ fen: string; hold: Hold } | null>(null);
  const [retry, setRetry] = useState<{
    fen: string;
    notice: VoiceNotice;
    origins?: Record<string, AlgebraicNotation>;
  } | null>(null);
  type Line = { text: string; source?: "own" | "guide"; englishIntro?: string };
  const [speaking, setSpeaking] = useState<Line | null>(null);
  const [handledPly, setHandledPly] = useState(ply);
  const ownDue = open && speakOwnMoves && ply > handledPly && ownMove !== null;
  const nextLine = useRef<Line | null>(null);
  // The player pressed the microphone over a spoken guide: the line still
  // being said, and any part of it not yet started, is dropped.
  const guideCut = useRef(false);
  // The opponent's move last dealt with, read aloud or not. A game resumed with
  // moves already made starts with them dealt with.
  const [handledSignal, setHandledSignal] = useState(aiMoveSignal);
  // A reply about to be read: listening must not start in the render
  // between the move and the voice.
  const speechDue =
    aiMoveSignal !== handledSignal && open && speakAiMoves && aiMove !== null;

  // Holds and retries belong to the position they were told in.
  const currentHold = hold?.fen === fen ? hold.hold : null;
  const currentRetry = retry?.fen === fen ? retry.notice : undefined;

  const { t, i18n } = useTranslation();
  const locale = findSupportedLocale(i18n.language) ?? "en";
  const onNotice = useCallback(
    (notice: VoiceNotice) => {
      let origins: Record<string, AlgebraicNotation> | undefined;
      if (spokenGuidance) {
        if (notice.kind === "ambiguous") {
          const moves = getLegalMoves(fen, { verbose: true }).filter((m) =>
            notice.candidates.includes(m.san),
          );
          const choices = Object.fromEntries(moves.map((m) => [m.from, m.san]));
          const byOrigin =
            moves.length > 1 && Object.keys(choices).length === moves.length;
          if (byOrigin) origins = choices;
          setSpeaking({
            source: "guide",
            text: byOrigin
              ? t("voiceInput.chooseOrigin")
              : t("voiceInput.specifyMove"),
          });
        } else if (notice.kind === "illegal-move") {
          const attempt = spokenAttemptText(notice.heard, locale);
          setSpeaking({
            source: "guide",
            englishIntro: attempt ? `I heard ${attempt}.` : undefined,
            text: t("voiceInput.illegalPrompt"),
          });
        } else if (notice.kind === "incorrect-move") {
          setSpeaking({
            source: "guide",
            englishIntro: `I heard ${spokenMoveText(notice.move)}.`,
            text: t("voiceInput.incorrectPrompt"),
          });
        } else if (
          notice.kind === "not-recognized" ||
          notice.kind === "not-heard"
        ) {
          setSpeaking({
            source: "guide",
            text:
              notice.kind === "not-heard"
                ? t("voiceInput.silencePrompt")
                : t("voiceInput.retryMove"),
          });
        }
      }
      if (listensAgainAfter(notice)) setRetry({ fen, notice, origins });
      else setHold({ fen, hold: { kind: "notice", notice } });
      if (notice.kind === "unavailable") onUnavailable?.();
    },
    [fen, locale, onUnavailable, spokenGuidance, t],
  );
  const holdMove = useCallback(
    (san: AlgebraicNotation) => {
      setRetry(null);
      setHold({ fen, hold: { kind: "move", move: san } });
      if (spokenGuidance)
        setSpeaking({ source: "guide", text: t("voiceInput.confirmPrompt") });
      onHeardMove(san);
    },
    [fen, onHeardMove, spokenGuidance, t],
  );
  const acceptMove = useCallback(
    (san: AlgebraicNotation) => {
      if (!autoSubmit) return holdMove(san);
      setRetry(null);
      setHold({ fen, hold: { kind: "stopped" } });
      if (onMove(san) !== false) return;
      // Refused: the position stays, so the hold set for the new position
      // must not stay with it, or the microphone would stay closed.
      setHold(null);
      onNotice({ kind: "incorrect-move", move: san });
    },
    [autoSubmit, fen, onMove, onNotice, holdMove],
  );

  const voice = useVoiceMoveInput({
    fen,
    enabled:
      open &&
      enabled &&
      !suspended &&
      speaking === null &&
      !speechDue &&
      !ownDue,
    stopOnNotice: spokenGuidance,
    origins:
      spokenGuidance && currentRetry?.kind === "ambiguous"
        ? retry?.origins
        : undefined,
    onMove: acceptMove,
    onUnsureMove: holdMove,
    onNotice,
    recognizer,
  });
  const { listen, stop, pendingRelease } = voice;

  // Announce only committed moves. Undo and loading an existing game
  // update the cursor without replaying history. A quick reply waits for
  // the player's line instead of cutting it short.
  useEffect(() => {
    if (ply === handledPly && aiMoveSignal === handledSignal) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mirror the game log in the speech queue
    setHandledPly(ply);
    setHandledSignal(aiMoveSignal);
    if (ownDue) {
      setSpeaking({
        source: "own",
        text: "You played " + spokenMoveText(ownMove),
      });
    }
    if (speechDue) {
      const reply = { text: "Your opponent played " + spokenMoveText(aiMove) };
      if (ownDue || speaking?.source === "own") nextLine.current = reply;
      else setSpeaking(reply);
    }
  }, [
    ply,
    handledPly,
    aiMoveSignal,
    handledSignal,
    ownDue,
    ownMove,
    speechDue,
    aiMove,
    speaking,
  ]);

  useEffect(() => {
    if (!open || !speaking) return;
    guideCut.current = false;
    let cancelled = false;
    const speak = () => {
      if (cancelled) return;
      const tags = Localization.getLocales().map((l) => l.languageTag);
      const lang = recognitionLanguage(
        speaking.source === "guide" ? locale : "en",
        tags,
      );
      const finish = () => {
        if (cancelled) return;
        setSpeaking(nextLine.current);
        nextLine.current = null;
      };
      // Cut before the voice started (it waited for the recognizer).
      if (guideCut.current) {
        finish();
        return;
      }
      // Keep the mic suspended across both utterances. A closed panel or
      // superseding move cancels the second part as well, and so does the
      // player cutting the guide short.
      const intro = speaking.englishIntro;
      if (intro && locale !== "en") {
        speaker.speak(intro, recognitionLanguage("en", tags), () => {
          if (cancelled) return;
          if (guideCut.current) finish();
          else speaker.speak(speaking.text, lang, finish);
        });
      } else {
        speaker.speak(
          intro ? `${intro} ${speaking.text}` : speaking.text,
          lang,
          finish,
        );
      }
    };
    const releasing = pendingRelease();
    if (releasing) void releasing.then(speak);
    else speak();
    return () => {
      cancelled = true;
    };
  }, [open, speaking, speaker, pendingRelease, locale]);
  // Closing the panel silences it.
  useEffect(() => {
    if (open) return;

    speaker.stop();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the voice is an outside system this mirrors
    setSpeaking(null);
    nextLine.current = null;
  }, [open, speaker]);
  useEffect(
    () => () => {
      speaker.stop();
    },
    [speaker],
  );

  // Listening, whenever nothing stands in its way.
  const canListen =
    voice.available &&
    open &&
    !suspended &&
    enabled &&
    speaking === null &&
    !speechDue &&
    !ownDue &&
    currentHold === null &&
    !voice.active;
  useEffect(() => {
    if (!canListen) return;
    // Most misses stay in the same session. If the service also ended
    // it, leave a visible break before cueing the next utterance.
    if (!currentRetry || spokenGuidance) return listen();
    const timer = setTimeout(listen, 400);
    return () => clearTimeout(timer);
  }, [canListen, listen, currentRetry, fen, spokenGuidance]);

  /**
   * The microphone in the footer: stops listening, or starts it over.
   *
   * Over a spoken guide (`spokenGuidance`) it cuts the guide short and
   * listens at once, for a player who already knows what to say again. The
   * retry the guide was about stays, so an origin asked for still narrows
   * the candidates; a pause the guide announced (nothing heard) or a move
   * it asked to confirm is let go, as a press after the guide would. The
   * microphone opens only once the voice reports itself stopped (`onEnd`
   * of `MoveSpeaker`), as after a guide read to the end, so the recognizer
   * does not start over the voice's last syllable.
   */
  const toggleMicrophone = useCallback(() => {
    if (speaking?.source === "guide") {
      guideCut.current = true;
      speaker.stop();
      setHold(null);
      return;
    }
    if (voice.active || (currentRetry && !currentHold)) {
      stop();
      setHold({ fen, hold: { kind: "stopped" } });
      return;
    }
    setRetry(null);
    setHold(null);
  }, [speaking, speaker, voice.active, stop, fen, currentRetry, currentHold]);

  let status: VoicePanelStatus;
  if (speaking !== null) {
    const { englishIntro, text, ...rest } = speaking;
    status = {
      kind: "speaking",
      ...rest,
      text: englishIntro ? `${englishIntro} ${text}` : text,
    };
  } else if (voice.listening) {
    status = {
      kind: "listening",
      retry: currentRetry,
      heard: voice.heard ?? undefined,
    };
  } else if (!enabled) status = { kind: "waiting" };
  else if (currentHold?.kind === "move") {
    status = { kind: "confirm", move: currentHold.move };
  } else if (currentHold?.kind === "notice") {
    status = { kind: "paused", notice: currentHold.notice };
  } else if (currentHold?.kind === "stopped" || suspended) {
    status = { kind: "paused" };
  }
  // Between two tries, or while the permission prompt is up.
  else status = { kind: "starting" };

  return {
    available: voice.available,
    listening: voice.listening,
    subscribeVolume: voice.subscribeVolume,
    status,
    toggleMicrophone,
  };
}
