import type { Locale, PieceType } from "@blindfold-chess/types";

import { SPOKEN_LEXICONS, type SpokenToken } from "./lexicon";

/**
 * A move written out the way a keypad types it, once the tokenizer has
 * lowered its case and deleted `-` and `=`: `nf3`, `exd5`, `e2e4`, `e8q`,
 * `nbd2`. Dictation writes a spoken square as "F3" and now and then a whole
 * move as "Nf3".
 */
const WRITTEN_MOVE = /^([kqrbn])?([a-h])?([1-8])?x?([a-h])([1-8])([qrbn])?$/;

const LATIN_MARKS = /[̀-ͯ]/g;
const HIRAGANA = /[ぁ-ゖ]/g;
/** Hiragana and katakana are laid out alike, this far apart. */
const KANA_OFFSET = 0x60;

const isAsciiLetter = (c: string | undefined) =>
  c !== undefined && c >= "a" && c <= "z";
const isAsciiDigit = (c: string | undefined) =>
  c !== undefined && c >= "0" && c <= "9";
const isAsciiWordChar = (c: string | undefined) =>
  isAsciiLetter(c) || isAsciiDigit(c);

/**
 * Brings a transcript to the form the lexicon keys are written in:
 * full-width letters and digits to ASCII, lower case, Latin diacritics
 * removed, hiragana to katakana, `-` and `=` deleted (so "O-O" is "oo" and
 * "e8=Q" is "e8q"), every other mark turned into a space.
 */
export function normalizeTranscript(transcript: string): string {
  return (
    transcript
      .normalize("NFKC")
      .toLowerCase()
      // Decomposing splits "ó" into "o" and a combining accent, which the
      // next line drops; Japanese voiced marks are outside that range and
      // are put back by the recomposition.
      .normalize("NFD")
      .replace(LATIN_MARKS, "")
      .normalize("NFC")
      .replace(HIRAGANA, (c) =>
        String.fromCharCode(c.charCodeAt(0) + KANA_OFFSET),
      )
      .replace(/[-=]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
  );
}

/**
 * Whether `text[start, end)` stands as a word of its own, as far as ASCII
 * goes: a letter at either edge must not continue into another letter, nor
 * a digit into another digit. "f" in "f3" stands alone and "a" in "takes"
 * does not. Kana and kanji have no such edges, since Japanese is written
 * without spaces.
 */
function standsAlone(text: string, start: number, end: number): boolean {
  const first = text[start];
  const last = text[end - 1];
  const before = text[start - 1];
  const after = text[end];
  if (isAsciiLetter(first) && isAsciiLetter(before)) return false;
  if (isAsciiDigit(first) && isAsciiDigit(before)) return false;
  if (isAsciiLetter(last) && isAsciiLetter(after)) return false;
  if (isAsciiDigit(last) && isAsciiDigit(after)) return false;
  return true;
}

function writtenMoveTokens(word: string): SpokenToken[] | null {
  const match = WRITTEN_MOVE.exec(word);
  if (!match) return null;
  const [, piece, fromFile, fromRank, toFile, toRank, promotion] = match;
  const tokens: SpokenToken[] = [];
  if (piece === "b") {
    // Lower-cased, "Bc4" and "bc4" are one word: either reading is left to
    // the matcher.
    tokens.push({ kind: "file", file: "b", orBishop: true });
  } else if (piece) {
    tokens.push({ kind: "piece", piece: piece as PieceType });
  }
  if (fromFile) tokens.push({ kind: "file", file: fromFile });
  if (fromRank) tokens.push({ kind: "rank", rank: fromRank });
  tokens.push({ kind: "file", file: toFile }, { kind: "rank", rank: toRank });
  if (promotion) {
    tokens.push({ kind: "piece", piece: promotion as PieceType });
  }
  return tokens;
}

function letterToken(letter: string): SpokenToken | null {
  if (letter === "b") return { kind: "file", file: "b", orBishop: true };
  if (letter >= "a" && letter <= "h") return { kind: "file", file: letter };
  if ("kqrn".includes(letter)) {
    return { kind: "piece", piece: letter as PieceType };
  }
  return null;
}

/**
 * Reads a recognizer's transcript into the parts of a move, in the order
 * they were said. Words the lexicon lists as said around a move ("takes",
 * "check", "を") are stepped over, so the tokens of "knight takes f3
 * check" are those of "knight f3". Anything else that is no part of a move
 * leaves one `unread` token, however many words it was.
 *
 * At each position the longest lexicon key wins, so "キングサイド" is the
 * castling side and not the king. A word no key covers is read as a
 * written move if it is one ("nf3"), and otherwise letter by letter, where
 * only a letter or digit standing alone counts.
 */
export function tokenizeSpokenMove(
  transcript: string,
  locale: Locale,
): SpokenToken[] {
  const text = normalizeTranscript(transcript);
  const lexicon = SPOKEN_LEXICONS[locale];
  const longestKey = Math.max(...Object.keys(lexicon).map((k) => k.length));
  const tokens: SpokenToken[] = [];
  const unread = () => {
    if (tokens.at(-1)?.kind !== "unread") tokens.push({ kind: "unread" });
  };

  let i = 0;
  while (i < text.length) {
    if (text[i] === " ") {
      i++;
      continue;
    }
    let matched = false;
    for (
      let length = Math.min(longestKey, text.length - i);
      length > 0;
      length--
    ) {
      const entry = lexicon[text.slice(i, i + length)];
      if (entry && standsAlone(text, i, i + length)) {
        tokens.push(...entry);
        i += length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    if (isAsciiWordChar(text[i]) && !isAsciiWordChar(text[i - 1])) {
      let end = i;
      while (isAsciiWordChar(text[end])) end++;
      const word = text.slice(i, end);
      const written = writtenMoveTokens(word);
      if (written) {
        tokens.push(...written);
        i = end;
        continue;
      }
      // A word of letters only, or a number of several digits: none of
      // its characters stands alone, so none could be a coordinate.
      if (word.length > 1 && /^(?:[a-z]+|[0-9]+)$/.test(word)) {
        unread();
        i = end;
        continue;
      }
    }

    const c = text[i];
    let token: SpokenToken | null = null;
    if (standsAlone(text, i, i + 1)) {
      if (isAsciiLetter(c)) token = letterToken(c);
      else if (c >= "1" && c <= "8") token = { kind: "rank", rank: c };
    }
    if (token) tokens.push(token);
    else unread();
    i++;
  }
  return tokens;
}
