/**
 * The spoken moves the voice help shows (音声入力の説明の例文): each a
 * phrase, in the app's language, and the move it is read as in a position.
 *
 * @description
 * The phrase is the `voiceHelp.examples.<key>` string, so that it reads as
 * a player of the language says it ("ナイト エフ スリー", "caballo f3").
 * The position and the move are here, where a test plays every phrase of
 * every language through the matcher: a help that shows a phrase the
 * matcher does not read, or reads as some other move, fails the build
 * instead of misleading a player.
 *
 * `other` is a second way to say the first example, which differs by
 * language: the piece's English name where the app is not in English (the
 * AI's move is read aloud in English everywhere, so it is what a player
 * hears and repeats), and the two squares where it is.
 *
 * The keyboard help uses these same positions, so that both helps teach the
 * same moves.
 */
export type VoiceHelpExample = {
  key: VoiceHelpExampleKey;
  fen: string;
  san: string;
};

export type VoiceHelpExampleKey =
  | "piece"
  | "pawn"
  | "other"
  | "pieceTo"
  | "pieceTakes"
  | "pawnTakes"
  | "castleShort"
  | "castleLong"
  | "promotion"
  | "byFile"
  | "byRank"
  | "bySquare"
  | "alphabet";

export type VoiceHelpPageKey =
  "basics" | "captures" | "special" | "twoPieces" | "trouble";

export const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
// After 1.e4 e5 2.Nf3 d6 3.d4 exd4: the knight and the queen can both take
// on d4.
export const PIECE_CAPTURE =
  "rnbqkbnr/ppp2ppp/3p4/8/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 4";
// After 1.e4 d5: the e-pawn can take on d5 or push to e5.
export const PAWN_CAPTURE =
  "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
// White may castle either side.
export const BOTH_CASTLINGS = "4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1";
// A white pawn on e7 promotes on e8 with check.
export const PROMOTION = "7k/4P3/8/8/8/8/8/4K3 w - - 0 1";
// Knights on b1 and f3 can both reach d2.
export const TWO_KNIGHTS = "4k3/8/8/8/8/5N2/8/RN3RK1 w - - 0 1";

// Both rooks can reach a3 from the a-file.
export const TWO_ROOKS = "7k/8/8/R7/8/8/8/R6K w - - 0 1";
// d6 shares the d-file and f2 the second rank with d2. All three reach e4.
export const THREE_KNIGHTS = "7k/8/3N4/8/8/8/3N1N2/7K w - - 0 1";

/** The help's pages in order, each with the examples under its text. */
export const VOICE_HELP_PAGES: readonly {
  key: VoiceHelpPageKey;
  examples: readonly VoiceHelpExample[];
}[] = [
  {
    key: "basics",
    examples: [
      { key: "piece", fen: START, san: "Nf3" },
      { key: "other", fen: START, san: "Nf3" },
      { key: "pawn", fen: START, san: "e4" },
    ],
  },
  {
    key: "captures",
    examples: [
      { key: "pieceTo", fen: PIECE_CAPTURE, san: "Nxd4" },
      { key: "pieceTakes", fen: PIECE_CAPTURE, san: "Nxd4" },
      { key: "pawnTakes", fen: PAWN_CAPTURE, san: "exd5" },
    ],
  },
  {
    key: "special",
    examples: [
      { key: "castleShort", fen: BOTH_CASTLINGS, san: "O-O" },
      { key: "castleLong", fen: BOTH_CASTLINGS, san: "O-O-O" },
      { key: "promotion", fen: PROMOTION, san: "e8=Q+" },
    ],
  },
  {
    key: "twoPieces",
    examples: [
      { key: "byFile", fen: TWO_KNIGHTS, san: "Nbd2" },
      { key: "byRank", fen: TWO_ROOKS, san: "R1a3" },
      { key: "bySquare", fen: THREE_KNIGHTS, san: "Nd2e4" },
    ],
  },
  {
    key: "trouble",
    examples: [{ key: "alphabet", fen: START, san: "e4" }],
  },
];
