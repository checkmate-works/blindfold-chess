/**
 * Spoken moves (音声での指し手入力): reading a speech recognizer's
 * transcript as a move in a position. Pure; the recognizer itself is the
 * app's (`apps/mobile/src/features/voice-input`).
 */
export type { SpokenMoveMatch } from "./match";
export { matchSpokenMove } from "./match";
export type { SpokenLexicon, SpokenToken } from "./lexicon";
export { SPOKEN_MOVE_VOCABULARY } from "./lexicon";
export { normalizeTranscript, tokenizeSpokenMove } from "./tokenize";
