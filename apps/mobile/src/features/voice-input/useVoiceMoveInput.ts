import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as Localization from "expo-localization";
import {
  tokenizeSpokenMove,
  matchSpokenMove,
  spokenMovePhrases,
} from "@blindfold-chess/features/ai-game/spoken-move";
import { getLegalMoves } from "@blindfold-chess/features/chess-core";
import { findSupportedLocale } from "@blindfold-chess/features/locale";
import type { AlgebraicNotation, Locale } from "@blindfold-chess/types";

import { microphoneReadyHaptics } from "../../lib/haptics";
import {
  getSpeechRecognizer,
  type SpeechRecognizer,
} from "./speech-recognizer";

// Only wait for a destination if a legal move actually needs disambiguation.
// A whole starting square may also be spoken without naming the piece.
function originTargets(fen: string, said: string, locale: Locale) {
  const tokens = tokenizeSpokenMove(said, locale);
  let index = 0;
  const first = tokens[index];
  const piece = first?.kind === "piece" ? first.piece : undefined;
  if (piece) index++;
  const column = tokens[index];
  const file = column?.kind === "file" ? column.file : undefined;
  if (file) index++;
  const row = tokens[index];
  const rank = row?.kind === "rank" ? row.rank : undefined;
  if (rank) index++;
  if (index !== tokens.length || (!piece && !(file && rank))) return [];
  let moves;
  try {
    moves = getLegalMoves(fen, { verbose: true });
  } catch {
    return [];
  }
  return moves
    .filter(
      (move) =>
        /^[KQRBN][a-h1-8][a-h1-8]?x?[a-h][1-8][+#]?$/.test(move.san) &&
        (!piece || piece === move.piece) &&
        (!file || file === move.from[0]) &&
        (!rank || rank === move.from[1]),
    )
    .map((move) => move.san);
}

/**
 * What the player is told when speaking did not produce a move, or produced
 * one that was not taken:
 *
 * - `not-recognized`: `heard` was written down but does not read as a
 *   move.
 * - `illegal-move`: `heard` is a move, and one that cannot be played in
 *   this position (`SpokenMoveMatch`'s `illegal`).
 * - `ambiguous`: what was said fits each of `candidates`.
 * - `incorrect-move`: `move` was heard clearly and is the one legal move
 *   that fits, but the screen did not take it (a puzzle's or a replayed
 *   game's wrong move), so the position stays. Only the voice panel tells
 *   it (`useVoicePanel`, when its `onMove` answers `false`); this hook
 *   never does. Like a misheard move, it is answered by listening again.
 * - `not-heard`, `unavailable`, `failed`: the recognizer's own
 *   (`SpeechProblem`).
 * - `permission-denied`: the microphone is not allowed.
 * - `model-missing`: Android has no on-device model for the language yet;
 *   its download has just been opened.
 */
export type VoiceNotice =
  | { kind: "not-recognized"; heard: string }
  | { kind: "illegal-move"; heard: string }
  | { kind: "ambiguous"; candidates: AlgebraicNotation[] }
  | { kind: "incorrect-move"; move: AlgebraicNotation }
  | { kind: "not-heard" }
  | { kind: "unavailable" }
  | { kind: "failed" }
  | { kind: "permission-denied" }
  | { kind: "model-missing" };

/**
 * The recognition language for each app language where the device's own
 * region says nothing (an English phone running the app in Japanese).
 */
const DEFAULT_RECOGNITION_LANGUAGE: Record<Locale, string> = {
  en: "en-US",
  ja: "ja-JP",
  es: "es-ES",
  "pt-BR": "pt-BR",
};

/**
 * The language to recognize: the app's, since the lexicon read afterwards
 * is the app language's, in the device's regional variant when the device
 * is set to the same language (a Mexican phone gets `es-MX`, whose
 * on-device model is the one it has).
 */
export function recognitionLanguage(
  locale: Locale,
  deviceLanguageTags: readonly string[],
): string {
  const sameLanguage = deviceLanguageTags.find(
    (tag) => tag.split("-")[0] === locale.split("-")[0],
  );
  return sameLanguage ?? DEFAULT_RECOGNITION_LANGUAGE[locale];
}

type Options = {
  /** The position spoken moves are read in. */
  fen: string;
  /** Whether the player may enter a move now. */
  enabled: boolean;
  /** The one legal move that was said, in the position's SAN. */
  onMove: (san: AlgebraicNotation) => void;
  /**
   * A move that was heard but must not be played unasked: a pawn move with
   * words in front of it that nothing explains (`SpokenMoveMatch`'s
   * `unsure`).
   */
  onUnsureMove: (san: AlgebraicNotation) => void;
  onNotice: (notice: VoiceNotice) => void;
  /** For tests; the device's recognizer otherwise. */
  origins?: Record<string, AlgebraicNotation>;
  stopOnNotice?: boolean;
  /** Practice shows the top transcript even after a match closes the microphone. */
  onTranscript?: (text: string) => void;
  recognizer?: SpeechRecognizer | null;
};

/**
 * Spoken move input (音声での指し手入力): one session listens for one move.
 *
 * @description
 * `toggle` opens the microphone for a move and closes it again
 * if it is open. What the recognizer writes down is read against the legal
 * moves of `fen` (`matchSpokenMove`), so the recognizer needs no chess
 * grammar: "night f3" can only be `Nf3`. One legal move goes to `onMove`,
 * or to `onUnsureMove` when the transcript leaves room for another piece;
 * unmatched interim guesses stay silent. A legal interim must survive
 * a short correction window because the recognizer may revise even the
 * piece ("c3" and "Nc3" are both legal in the initial position). Final
 * segments are handled immediately except for a promotion or origin awaiting
 * the rest of the move. An unsure interim waits for its final
 * instead: the words that make it unsure are the ones a recognizer most
 * often rewrites. A failed segment can be followed by
 * another attempt without reopening the microphone.
 *
 * `heard` is what the recognizer has written of the utterance in progress,
 * for the panel to show while the player is still speaking, and
 * `subscribeVolume` the input level. The level changes ten times a second,
 * so it is handed to listeners and kept out of React state.
 *
 * The microphone never stays open past the turn: a change of `fen`,
 * `enabled` going false and unmounting all stop it, so the engine's turn
 * and the next screen are never listened to. Nothing is recorded or kept,
 * and the audio is recognized on the device (`speech-recognizer.ts`).
 *
 * `available` is false where the device cannot do that; the screen then
 * offers no microphone at all.
 */
export function useVoiceMoveInput({
  fen,
  enabled,
  onMove,
  onUnsureMove,
  onNotice,
  origins,
  onTranscript,
  stopOnNotice,
  recognizer = getSpeechRecognizer(),
}: Options) {
  const { i18n } = useTranslation();
  const locale = findSupportedLocale(i18n.language) ?? "en";
  const [phase, setPhase] = useState<"idle" | "starting" | "listening">("idle");
  const [heard, setHeard] = useState<string | null>(null);
  const volumeListeners = useRef(new Set<(level: number) => void>());
  const subscribeVolume = useCallback((listener: (level: number) => void) => {
    const listeners = volumeListeners.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const emitVolume = useCallback((level: number) => {
    for (const listener of volumeListeners.current) listener(level);
  }, []);
  const rest = useCallback(() => {
    setPhase("idle");
    setHeard(null);
    emitVolume(0);
  }, [emitVolume]);
  // The session in progress, from the tap that asked for it (so through
  // the permission prompt) until it ends or is cancelled. `stop` is there
  // once the recognizer has been started.
  const session = useRef<{ stop?: () => void } | null>(null);

  // The latest of everything a result is read with: the transcript of an
  // utterance arrives after renders that may have replaced them.
  const latest = useRef({
    fen,
    locale,
    onMove,
    onUnsureMove,
    onNotice,
    origins,
    onTranscript,
    stopOnNotice,
  });
  useEffect(() => {
    latest.current = {
      fen,
      locale,
      onMove,
      onUnsureMove,
      onNotice,
      origins,
      onTranscript,
      stopOnNotice,
    };
  });

  const cancel = useCallback(() => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    rest();
    if (current.stop) {
      current.stop();
      recognizer?.abort();
    }
  }, [recognizer, rest]);

  // Whatever ends the player's turn in this position ends the listening.
  useEffect(() => cancel, [fen, enabled, cancel]);

  const start = useCallback(async () => {
    if (!recognizer) return;
    const current: { stop?: () => void } = {};
    session.current = current;
    setPhase("starting");
    const stillCurrent = () => session.current === current;
    const give = (notice: VoiceNotice) => {
      if (!stillCurrent()) return;
      session.current = null;
      rest();
      latest.current.onNotice(notice);
    };

    const lang = recognitionLanguage(
      latest.current.locale,
      Localization.getLocales().map((l) => l.languageTag),
    );
    try {
      const permission = await recognizer.requestMicrophonePermission();
      if (!permission.granted) return give({ kind: "permission-denied" });
      if (!stillCurrent()) return;
      if (!(await recognizer.hasOnDeviceModel(lang))) {
        if (!stillCurrent()) return;
        recognizer.downloadOnDeviceModel(lang);
        return give({ kind: "model-missing" });
      }
      await recognizer.pendingRelease();
    } catch {
      return give({ kind: "failed" });
    }
    // Cancelled while the permission prompt was up.
    if (!stillCurrent()) return;

    let pending: ReturnType<typeof setTimeout> | undefined;
    // An end can arrive without a final segment. Keep only the latest
    // hypothesis and never repeat a notice already shown for a final.
    type HeardMove = { kind: "move"; san: AlgebraicNotation; unsure?: true };
    let outcome: VoiceNotice | HeardMove | null = { kind: "not-heard" };
    const hand = (move: HeardMove) => {
      if (move.unsure) latest.current.onUnsureMove(move.san);
      else latest.current.onMove(move.san);
    };
    const accept = (move: HeardMove) => {
      if (!stillCurrent()) return;
      cancel();
      hand(move);
    };
    let prefix:
      | { text: string; expires: number; targets?: AlgebraicNotation[] }
      | undefined;
    const report = (notice: VoiceNotice) => {
      if (!stillCurrent()) return;
      prefix = undefined;
      outcome = null;
      setHeard(null);
      if (latest.current.stopOnNotice) cancel();
      latest.current.onNotice(notice);
    };
    const unsubscribe = recognizer.listen(
      {
        lang,
        phrases: [
          ...Object.keys(latest.current.origins ?? {}),
          ...spokenMovePhrases(latest.current.fen, latest.current.locale),
        ],
      },
      {
        onStart: () => {
          if (!stillCurrent()) return;
          setPhase("listening");
          microphoneReadyHaptics();
        },
        onTranscripts: (received, isFinal) => {
          if (!stillCurrent()) return;
          let transcripts = received;
          const now = latest.current;
          let said = transcripts.find((t) => t.trim() !== "")?.trim();
          if (prefix && !said) return;
          clearTimeout(pending);
          if (prefix && Date.now() >= prefix.expires) {
            prefix = undefined;
          }
          // Recheck the combined words against the original legal candidates.
          // A new move or a cumulative revision must stand on its own.
          if (prefix && said) {
            const tokens = tokenizeSpokenMove(said, now.locale);
            const combined = `${prefix.text} ${said}`;
            const joined =
              prefix.targets &&
              matchSpokenMove(now.fen, [combined], now.locale);
            const completes = prefix.targets
              ? joined?.kind === "move" &&
                !joined.unsure &&
                prefix.targets.includes(joined.san) &&
                tokens.every((t) => t.kind === "file" || t.kind === "rank")
              : tokens.length === 1 && tokens[0].kind === "piece";
            if (completes) {
              said = combined;
              transcripts = [said];
            } else if (isFinal) {
              prefix = undefined;
            }
          }
          if (said) now.onTranscript?.(said);
          // A final is answered with a move or a notice, which says what
          // was heard itself.
          setHeard(isFinal ? null : (said ?? null));
          // An origin is a reply to a specific question. Never act on
          // the first half of a longer utterance or a lower alternative.
          if (now.origins && said) {
            const tokens = tokenizeSpokenMove(said, now.locale);
            const [file, rank] = tokens;
            if (
              tokens.length === 2 &&
              file.kind === "file" &&
              rank.kind === "rank"
            ) {
              const san = now.origins[file.file + rank.rank];
              if (san) {
                if (isFinal) return accept({ kind: "move", san });
                outcome = { kind: "move", san, unsure: true };
                return;
              }
            }
          }
          const match = matchSpokenMove(now.fen, transcripts, now.locale, {
            interim: !isFinal,
          });
          if (match.kind === "move") {
            if (isFinal) return accept(match);
            outcome = match;
            if (!match.unsure) {
              pending = setTimeout(
                () => accept(match),
                match.interim === "extend" ? 600 : 300,
              );
            }
            return;
          }
          const notice: VoiceNotice =
            match.kind === "ambiguous"
              ? { kind: "ambiguous", candidates: match.candidates }
              : match.kind === "illegal"
                ? { kind: "illegal-move", heard: match.heard }
                : said
                  ? { kind: "not-recognized", heard: said }
                  : { kind: "not-heard" };
          if (said && !now.origins) {
            const targets =
              notice.kind === "ambiguous"
                ? []
                : originTargets(now.fen, said, now.locale);
            const base =
              notice.kind === "ambiguous" && notice.candidates[0].split("=")[0];
            const promotion =
              notice.kind === "ambiguous" &&
              notice.candidates.every((san) => san.startsWith(`${base}=`)) &&
              matchSpokenMove(now.fen, [said], now.locale).kind === "ambiguous";
            if (promotion || targets.length) {
              const graceMs = 1500;
              prefix = {
                text: said,
                expires: Date.now() + graceMs,
                targets: promotion ? undefined : targets,
              };
              outcome = notice;
              setHeard(said);
              if (isFinal) pending = setTimeout(() => report(notice), graceMs);
              return;
            }
          }
          if (isFinal && notice.kind !== "not-heard") {
            report(notice);
          } else {
            outcome = notice;
          }
        },
        onProblem: (problem) => {
          if (!stillCurrent()) return;
          clearTimeout(pending);
          outcome = { kind: problem };
        },
        onVolume: (level) => {
          if (stillCurrent()) emitVolume(level);
        },
        onEnd: () => {
          if (!stillCurrent()) return;
          clearTimeout(pending);
          session.current = null;
          rest();
          if (outcome?.kind === "move") hand(outcome);
          else if (outcome) latest.current.onNotice(outcome);
        },
      },
    );
    current.stop = () => {
      clearTimeout(pending);
      unsubscribe();
    };
  }, [cancel, recognizer, rest, emitVolume]);

  const pendingRelease = useCallback(
    () => recognizer?.pendingRelease(),
    [recognizer],
  );

  const toggle = useCallback(() => {
    if (session.current) cancel();
    else if (enabled) void start();
  }, [cancel, enabled, start]);

  /** Opens the microphone unless it is already open. */
  const listen = useCallback(() => {
    if (!session.current && enabled) void start();
  }, [enabled, start]);

  return {
    available: recognizer !== null,
    pendingRelease,
    active: phase !== "idle",
    listening: phase === "listening",
    heard,
    subscribeVolume,
    toggle,
    listen,
    stop: cancel,
  };
}
