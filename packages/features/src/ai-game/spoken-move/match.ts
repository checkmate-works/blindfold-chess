import type {
  AlgebraicNotation,
  Locale,
  PieceType,
} from "@blindfold-chess/types";

import { getLegalMoves } from "../../chess-core/moves";
import type { MoveResult } from "../../chess-core/types";
import type { SpokenToken } from "./lexicon";
import { ENGLISH_PIECES } from "./speak";
import { normalizeTranscript, tokenizeSpokenMove } from "./tokenize";

/**
 * What a transcript came to in a position:
 *
 * - `move`: exactly one legal move fits what was said. `unsure` marks one
 *   that needs confirmation: competing pawn and piece readings, or a pawn move read
 *   from a transcript with words in front of it that nothing explains
 *   ("nine f3", "無いと f3"). Such a word is as likely a piece name the
 *   recognizer wrote some other way, and the move then a different one,
 *   which in a game cannot be taken back.
 * - `ambiguous`: several do, and the player has to say more ("knight d2"
 *   with knights on b1 and f3, or a promotion with no piece named).
 * - `illegal`: `heard` is a move said in full, and one that cannot be
 *   played here ("knight f6" from the starting position, "castle" with
 *   the king already moved). Every word of it was read and together they
 *   describe a move, so the player is told the move is not legal rather
 *   than that they were not understood, which would have them repeat the
 *   same move more clearly. `heard` is the transcript as the recognizer
 *   wrote it, not a notation rebuilt from it: where the recognizer
 *   changed the square ("f6" for a spoken "f3"), the player sees that.
 * - `none`: what was said does not read as a move: nothing in it was part
 *   of one, the parts make none (a piece and no square, two destinations),
 *   or words nothing explains stand beside them, which leaves open what
 *   the move was meant to be.
 */
export type SpokenMoveMatch =
  | {
      kind: "move";
      san: AlgebraicNotation;
      unsure?: true;
      interim?: "extend";
    }
  | { kind: "ambiguous"; candidates: AlgebraicNotation[] }
  | { kind: "illegal"; heard: string }
  | { kind: "none" };

/** A move as the tokens of one reading describe it. */
type Description =
  | { castle: "k" | "q" | "either" }
  | {
      to: string;
      fromFile?: string;
      fromRank?: string;
      /** Absent when no piece was named. */
      piece?: PieceType;
      promotion?: PieceType;
      /** No piece was named, and unread words came before the square. */
      unsure?: true;
    };

/**
 * How many tokens with two readings one transcript is expanded for (2^n
 * readings). A real move has two or three at most ("caballo de g1 a f3");
 * past that the rest are taken at face value.
 */
const MAX_OPEN_TOKENS = 4;

/**
 * Every way to settle the tokens that have two readings: an `optional`
 * coordinate is kept or dropped, an `orBishop` "b" is the file or the
 * piece.
 */
function readings(tokens: readonly SpokenToken[]): SpokenToken[][] {
  let results: SpokenToken[][] = [[]];
  let open = 0;
  for (const token of tokens) {
    const isOpen =
      (token.kind === "file" && (token.optional || token.orBishop)) ||
      (token.kind === "rank" && token.optional);
    if (!isOpen || open >= MAX_OPEN_TOKENS) {
      results = results.map((r) => [...r, token]);
      continue;
    }
    open++;
    const other: SpokenToken[] =
      token.kind === "file" && token.orBishop
        ? [{ kind: "piece", piece: "b" }]
        : [];
    results = results.flatMap((r) => [
      [...r, token],
      [...r, ...other],
    ]);
  }
  return results;
}

/**
 * The move one reading describes, or `null` when its tokens do not make a
 * move.
 *
 * The destination is the last file followed directly by a rank. Before it
 * may come one piece and the origin, as a file, a rank or a whole square
 * ("knight b d2", "rook 1 e2", "e2 e4"); after it only the piece a pawn
 * promotes to. Anything else left over (a second destination, a stray
 * rank) means the transcript was not this move, and guessing which half to
 * believe would play a move the player did not say.
 *
 * Unread words take no part in any of this, wherever they stand; they only
 * make a move with no piece named `unsure` when they come before its
 * destination, where a piece name would have been.
 */
function describe(spoken: readonly SpokenToken[]): Description | null {
  const tokens = spoken.filter((t) => t.kind !== "unread");
  if (tokens.some((t) => t.kind === "castle" || t.kind === "side")) {
    if (tokens.some((t) => t.kind === "file" || t.kind === "rank")) return null;
    const sides = new Set(
      tokens.flatMap((t) => (t.kind === "side" ? [t.side] : [])),
    );
    if (sides.size > 1) return null;
    const [side] = sides;
    return { castle: side ?? "either" };
  }

  let destination = -1;
  for (let i = 0; i + 1 < tokens.length; i++) {
    if (tokens[i].kind === "file" && tokens[i + 1].kind === "rank") {
      destination = i;
    }
  }
  if (destination < 0) return null;
  const file = tokens[destination];
  const rank = tokens[destination + 1];
  if (file.kind !== "file" || rank.kind !== "rank") return null;

  const description: Description & { to: string } = {
    to: file.file + rank.rank,
  };
  for (const token of tokens.slice(0, destination)) {
    if (token.kind === "piece") {
      if (description.piece) return null;
      description.piece = token.piece;
    } else if (token.kind === "file") {
      // A file after the origin's rank would be a second square.
      if (description.fromFile || description.fromRank) return null;
      description.fromFile = token.file;
    } else if (token.kind === "rank") {
      if (description.fromRank) return null;
      description.fromRank = token.rank;
    }
  }
  const after = tokens.slice(destination + 2);
  if (after.length > 1) return null;
  if (after.length === 1) {
    const [promotion] = after;
    if (promotion.kind !== "piece") return null;
    description.promotion = promotion.piece;
  }
  if (!description.piece) {
    const unreadAt = spoken.findIndex((t) => t.kind === "unread");
    if (unreadAt >= 0 && unreadAt < spoken.indexOf(file)) {
      description.unsure = true;
    }
  }
  return description;
}

/** Echo a recognized but illegal move in English without inventing a legal SAN. */
export function spokenAttemptText(
  transcript: string,
  locale: Locale,
): string | null {
  const tokens = tokenizeSpokenMove(transcript, locale);
  if (tokens.some((token) => token.kind === "unread")) return null;
  for (const reading of readings(tokens)) {
    const move = describe(reading);
    if (!move) continue;
    if ("castle" in move) {
      if (move.castle === "either") return "castle";
      return move.castle === "k" ? "castle kingside" : "castle queenside";
    }
    const from = (move.fromFile ?? "") + (move.fromRank ?? "");
    return [
      move.piece && ENGLISH_PIECES[move.piece],
      from,
      move.to,
      move.promotion && ENGLISH_PIECES[move.promotion],
    ]
      .filter(Boolean)
      .join(" ");
  }
  return null;
}

function fits(move: MoveResult, description: Description): boolean {
  if ("castle" in description) {
    if (description.castle === "either") {
      return move.flags.includes("k") || move.flags.includes("q");
    }
    return move.flags.includes(description.castle);
  }
  if (move.to !== description.to) return false;
  if (description.fromFile && move.from[0] !== description.fromFile) {
    return false;
  }
  if (description.fromRank && move.from[1] !== description.fromRank) {
    return false;
  }
  if (description.promotion && move.promotion !== description.promotion) {
    return false;
  }
  if (description.piece) return move.piece === description.piece;
  // No piece named: a pawn, as in written notation, unless both squares
  // were given ("g1 f3"), which names the piece by where it stands.
  const wholeOrigin = description.fromFile && description.fromRank;
  return wholeOrigin ? true : move.piece === "p";
}

type Candidate = { move: MoveResult; unsure: boolean; bare: boolean };

/**
 * The legal moves in `fen` that `transcript` can be read as, as SAN, each
 * with whether every reading that gives it is `unsure`; and whether the
 * transcript `saysMove`: every word of it was read and some reading
 * describes a move, legal or not.
 */
function candidates(
  legalMoves: readonly MoveResult[],
  transcript: string,
  locale: Locale,
): {
  found: Map<AlgebraicNotation, Candidate>;
  saysMove: boolean;
} {
  const found = new Map<AlgebraicNotation, Candidate>();
  const tokens = tokenizeSpokenMove(transcript, locale);
  let described = false;
  for (const reading of readings(tokens)) {
    const description = describe(reading);
    if (!description) continue;
    described = true;
    const unsure = "to" in description && description.unsure === true;
    for (const move of legalMoves) {
      if (!fits(move, description)) continue;
      const known = found.get(move.san);
      const bare =
        "to" in description &&
        !description.piece &&
        !description.fromFile &&
        !description.fromRank &&
        !description.promotion;
      found.set(move.san, {
        move,
        bare: bare && (known?.bare ?? true),
        unsure: unsure && (known?.unsure ?? true),
      });
    }
  }
  return {
    found,
    saysMove: described && !tokens.some((t) => t.kind === "unread"),
  };
}

/**
 * Finds the move a player said, from what a speech recognizer wrote down.
 *
 * @description
 * `transcripts` are the recognizer's alternatives for one utterance, most
 * likely first. The position does the work a chess-aware recognizer would:
 * a transcript counts only for the legal moves it describes, so "night f3"
 * is `Nf3` and a mishearing that names no legal move is passed over for
 * the next alternative. Keep the first clear legal reading, except when
 * a bare pawn destination may have lost a piece name. In that case votes
 * choose only the suggestion, never an automatic move.
 *
 * When no transcript fits a legal move, the likeliest one that says a move
 * in full makes the answer `illegal`; an unsure move comes before it,
 * since that one can still be played.
 *
 * The SAN returned is the position's own (`Nbd2`, `exd5`, `Qh7#`),
 * whatever was left unsaid. Never throws: an unparseable `fen` is `none`.
 */
export function matchSpokenMove(
  fen: string,
  transcripts: readonly string[],
  locale: Locale,
  { interim = false } = {},
): SpokenMoveMatch {
  let legalMoves: MoveResult[];
  try {
    legalMoves = getLegalMoves(fen, { verbose: true });
  } catch {
    return { kind: "none" };
  }
  let unsure: Candidate | undefined;
  let first: Candidate | undefined;
  let conflict = false;
  const votes = new Map<MoveResult, number>();
  let illegal: SpokenMoveMatch | undefined;
  const seen = new Set<string>();
  for (const transcript of transcripts) {
    const normalized = normalizeTranscript(transcript);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    const { found, saysMove } = candidates(legalMoves, transcript, locale);
    if (found.size === 0) {
      if (saysMove) illegal ??= { kind: "illegal", heard: transcript.trim() };
      continue;
    }
    if (found.size > 1 && !first && !unsure) {
      return { kind: "ambiguous", candidates: [...found.keys()] };
    }
    // Two knights may both explain a lower-ranked "knight f3". That
    // still casts doubt on "f3", even though neither knight wins a vote.
    if (
      first?.bare &&
      found.size > 1 &&
      [...found.values()].some(
        ({ move }) => move.to === first?.move.to && move.piece !== "p",
      )
    ) {
      return { kind: "move", san: first.move.san, unsure: true };
    }
    if (found.size !== 1) {
      if (found.size > 1) conflict = true;
      continue;
    }
    const [candidate] = found.values();
    const { move } = candidate;
    if (candidate.unsure) {
      unsure ??= candidate;
      continue;
    }
    // A lower alternative can explain an unread prefix, but an unrelated
    // destination is no evidence for what the missing word was.
    if (unsure && !first && move.to !== unsure.move.to) continue;
    first ??= candidate;
    if (move !== first.move) conflict = true;
    if (!first.bare && !interim) return { kind: "move", san: first.move.san };
    if (move.to === first.move.to) votes.set(move, (votes.get(move) ?? 0) + 1);
  }
  if (!first)
    return unsure
      ? { kind: "move", san: unsure.move.san, unsure: true }
      : (illegal ?? { kind: "none" });
  if (!first.bare || votes.size === 1) {
    const { san, to } = first.move;
    // Competing hypotheses can still change. Even with a single hypothesis,
    // allow extra time to restore a dropped piece name on a shared square.
    if (interim && conflict) return { kind: "move", san, unsure: true };
    if (
      interim &&
      first.bare &&
      legalMoves.some((m) => m.to === to && m.piece !== "p")
    ) {
      return { kind: "move", san, interim: "extend" };
    }
    return { kind: "move", san };
  }
  // Map insertion order breaks ties in recognition order.
  let best = first.move;
  for (const [move, count] of votes) {
    if (count > (votes.get(best) ?? 0)) best = move;
  }
  return { kind: "move", san: best.san, unsure: true };
}
