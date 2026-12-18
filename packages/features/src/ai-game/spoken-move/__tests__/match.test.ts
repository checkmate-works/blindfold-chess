import { describe, expect, it } from "vitest";

import { getStartingFen } from "../../../chess-core/fen";
import { matchSpokenMove, spokenAttemptText } from "../match";

const START = getStartingFen();
// After 1.e4 d5: the e-pawn can take on d5 or push to e5.
const PAWN_TENSION =
  "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
// Knights on b1 and f3 can both reach d2. White to move.
const TWO_KNIGHTS = "4k3/8/8/8/8/5N2/8/RN3RK1 w - - 0 1";
// Rooks on d1 and d8 both reach d4.
const STACKED_ROOKS = "3R4/7k/8/8/8/8/8/3R2K1 w - - 0 1";
// White may castle either side.
const BOTH_CASTLINGS = "4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1";
// White may castle short only.
const SHORT_CASTLING_ONLY = "4k3/8/8/8/8/8/8/4K2R w K - 0 1";
// A white pawn on e7 promotes on e8, where a queen or rook checks the king
// on h8.
const PROMOTION = "7k/4P3/8/8/8/8/8/4K3 w - - 0 1";
// The bishop on f1 and the pawn on b3 can both take on c4.
const BISHOP_OR_PAWN = "4k3/8/8/8/2p5/1P6/8/4KB2 w - - 0 1";
// Black to move after 1.e4.
const BLACK_TO_MOVE =
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

const move = (san: string) => ({ kind: "move", san });
const illegal = (heard: string) => ({ kind: "illegal", heard });

describe("matchSpokenMove", () => {
  describe("English", () => {
    it.each([
      ["e4", "e4"],
      ["E4", "e4"],
      ["E 4", "e4"],
      ["e four", "e4"],
      ["echo 4", "e4"],
      ["pawn e4", "e4"],
      ["pawn to E4.", "e4"],
      ["Knight f3", "Nf3"],
      ["night F3", "Nf3"],
      ["knight to F three", "Nf3"],
      ["Knight ef 3", "Nf3"],
      ["Nf3", "Nf3"],
      ["g1 f3", "Nf3"],
      ["G1F3", "Nf3"],
      ["e2-e4", "e4"],
    ])("reads %j from the starting position as %s", (said, san) => {
      expect(matchSpokenMove(START, [said], "en")).toEqual(move(san));
    });

    it("reads a pawn capture named by its file", () => {
      expect(matchSpokenMove(PAWN_TENSION, ["e takes d5"], "en")).toEqual(
        move("exd5"),
      );
      expect(matchSpokenMove(PAWN_TENSION, ["exd5"], "en")).toEqual(
        move("exd5"),
      );
    });

    it("returns the position's own SAN for a capture said without 'takes'", () => {
      expect(matchSpokenMove(PAWN_TENSION, ["e d5"], "en")).toEqual(
        move("exd5"),
      );
    });

    it("does not take a pawn move for a piece move, nor the reverse", () => {
      expect(matchSpokenMove(START, ["f3"], "en")).toEqual(move("f3"));
      expect(matchSpokenMove(START, ["bishop f3"], "en")).toEqual(
        illegal("bishop f3"),
      );
    });

    it("asks for more when two pieces of the kind reach the square", () => {
      const result = matchSpokenMove(TWO_KNIGHTS, ["knight d2"], "en");
      expect(result.kind).toBe("ambiguous");
      expect(
        result.kind === "ambiguous" ? [...result.candidates].sort() : [],
      ).toEqual(["Nbd2", "Nfd2"]);
    });

    it("tells the pieces apart by the origin's file, rank or square", () => {
      expect(matchSpokenMove(TWO_KNIGHTS, ["knight b d2"], "en")).toEqual(
        move("Nbd2"),
      );
      expect(matchSpokenMove(TWO_KNIGHTS, ["knight f3 d2"], "en")).toEqual(
        move("Nfd2"),
      );
      expect(matchSpokenMove(STACKED_ROOKS, ["rook 1 d4"], "en")).toEqual(
        move("R1d4"),
      );
      expect(matchSpokenMove(STACKED_ROOKS, ["rook eight d4"], "en")).toEqual(
        move("R8d4"),
      );
    });

    it("reads a lone b as the bishop when no b-pawn makes the move", () => {
      expect(matchSpokenMove(START, ["B c4"], "en")).toEqual(illegal("B c4"));
      const afterE4 =
        "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
      expect(matchSpokenMove(afterE4, ["B c4"], "en")).toEqual(move("Bc4"));
      expect(matchSpokenMove(afterE4, ["Bc4"], "en")).toEqual(move("Bc4"));
    });

    it("asks for more when a lone b could be the bishop or the b-pawn", () => {
      const result = matchSpokenMove(BISHOP_OR_PAWN, ["b c4"], "en");
      expect(result.kind).toBe("ambiguous");
      expect(
        result.kind === "ambiguous" ? [...result.candidates].sort() : [],
      ).toEqual(["Bxc4", "bxc4"]);
    });

    it.each([
      ["short castle", "O-O"],
      ["castle kingside", "O-O"],
      ["king side castle", "O-O"],
      ["O-O", "O-O"],
      ["long castle", "O-O-O"],
      ["castles queen side", "O-O-O"],
      ["O-O-O", "O-O-O"],
    ])("reads %j as %s", (said, san) => {
      expect(matchSpokenMove(BOTH_CASTLINGS, [said], "en")).toEqual(move(san));
    });

    it("reads a bare 'castle' when only one castling is legal", () => {
      expect(matchSpokenMove(SHORT_CASTLING_ONLY, ["castle"], "en")).toEqual(
        move("O-O"),
      );
      expect(matchSpokenMove(BOTH_CASTLINGS, ["castle"], "en").kind).toBe(
        "ambiguous",
      );
    });

    it("reads the promotion piece said after the square", () => {
      expect(matchSpokenMove(PROMOTION, ["e8 queen"], "en")).toEqual(
        move("e8=Q+"),
      );
      expect(matchSpokenMove(PROMOTION, ["e8 equals knight"], "en")).toEqual(
        move("e8=N"),
      );
      expect(matchSpokenMove(PROMOTION, ["e8=R"], "en")).toEqual(move("e8=R+"));
    });

    it("recovers Android's Ea Queen only as a complete promotion", () => {
      expect(matchSpokenMove(PROMOTION, ["Ea Queen", "Queen"], "en")).toEqual(
        move("e8=Q+"),
      );
      expect(matchSpokenMove(PROMOTION, ["Ea"], "en").kind).toBe("none");
      expect(matchSpokenMove(START, ["Ea Queen"], "en")).toEqual(
        illegal("Ea Queen"),
      );
    });

    it("asks for the piece when a promotion names none", () => {
      const result = matchSpokenMove(PROMOTION, ["e8"], "en");
      expect(result.kind).toBe("ambiguous");
      expect(result.kind === "ambiguous" ? result.candidates : []).toHaveLength(
        4,
      );
    });

    it("reads the side to move's moves", () => {
      expect(matchSpokenMove(BLACK_TO_MOVE, ["knight f6"], "en")).toEqual(
        move("Nf6"),
      );
      expect(matchSpokenMove(BLACK_TO_MOVE, ["knight f3"], "en")).toEqual(
        illegal("knight f3"),
      );
    });

    it("steps over words that are no part of a move", () => {
      expect(
        matchSpokenMove(START, ["I play knight takes f3 check"], "en"),
      ).toEqual(move("Nf3"));
    });

    it("does not read letters inside other words as files", () => {
      expect(matchSpokenMove(START, ["made 4"], "en")).toEqual({
        kind: "none",
      });
    });

    it("refuses a transcript with two destinations", () => {
      expect(matchSpokenMove(START, ["knight f3 e4 d4"], "en")).toEqual({
        kind: "none",
      });
    });
  });

  describe("a move that cannot be played", () => {
    it("is told apart from words that are no move", () => {
      expect(matchSpokenMove(START, ["knight takes f6"], "en")).toEqual(
        illegal("knight takes f6"),
      );
      expect(matchSpokenMove(START, ["e2 e5"], "en")).toEqual(illegal("e2 e5"));
      expect(matchSpokenMove(START, ["castle"], "en")).toEqual(
        illegal("castle"),
      );
      expect(matchSpokenMove(START, ["ナイトf6"], "ja")).toEqual(
        illegal("ナイトf6"),
      );
      expect(matchSpokenMove(START, ["hello there"], "en")).toEqual({
        kind: "none",
      });
    });

    it("is not claimed where the parts make no move", () => {
      expect(matchSpokenMove(START, ["knight"], "en")).toEqual({
        kind: "none",
      });
      expect(matchSpokenMove(START, ["knight f3 e4 d4"], "en")).toEqual({
        kind: "none",
      });
    });

    it("is not claimed beside words nothing explains", () => {
      expect(matchSpokenMove(START, ["nine f6"], "en")).toEqual({
        kind: "none",
      });
      expect(matchSpokenMove(START, ["knight f6 banana"], "en")).toEqual({
        kind: "none",
      });
    });

    it("gives way to any transcript that fits a legal move", () => {
      expect(matchSpokenMove(START, ["knight f6", "knight f3"], "en")).toEqual(
        move("Nf3"),
      );
      expect(matchSpokenMove(START, ["knight f6", "nine f3"], "en")).toEqual({
        kind: "move",
        san: "f3",
        unsure: true,
      });
    });

    it("is the likeliest transcript that says a move in full", () => {
      expect(
        matchSpokenMove(START, ["hello there", "knight f6", "bishop c4"], "en"),
      ).toEqual(illegal("knight f6"));
    });
  });

  describe("alternatives", () => {
    it("passes over a transcript that names no legal move", () => {
      expect(
        matchSpokenMove(START, ["night have three", "knight f3"], "en"),
      ).toEqual(move("Nf3"));
    });

    it("lets the likeliest transcript that fits decide", () => {
      expect(matchSpokenMove(START, ["e4", "d4"], "en")).toEqual(move("e4"));
      expect(
        matchSpokenMove(TWO_KNIGHTS, ["knight d2", "knight b d2"], "en").kind,
      ).toBe("ambiguous");
    });

    it("is none for no transcripts, for silence and for a broken FEN", () => {
      expect(matchSpokenMove(START, [], "en")).toEqual({ kind: "none" });
      expect(matchSpokenMove(START, [""], "en")).toEqual({ kind: "none" });
      expect(matchSpokenMove("not a fen", ["e4"], "en")).toEqual({
        kind: "none",
      });
    });
  });

  describe("Japanese", () => {
    it.each([
      ["E4", "e4"],
      ["ｅ４", "e4"],
      ["イー4", "e4"],
      ["いいよん", "e4"],
      ["イーフォー", "e4"],
      ["e四", "e4"],
      ["ポーンをe4へ", "e4"],
      ["ナイトF3", "Nf3"],
      ["ナイト F3", "Nf3"],
      ["ないとえふさん", "Nf3"],
      ["ナイトエフ３", "Nf3"],
      ["内藤F3", "Nf3"],
      ["ナイトシースリー", "Nc3"],
      ["Nights C3", "Nc3"],
      ["Night シースリー", "Nc3"],
      ["Knight C3", "Nc3"],
      ["ナイトをf3に", "Nf3"],
      ["ナイトf3チェック", "Nf3"],
    ])("reads %j from the starting position as %s", (said, san) => {
      expect(matchSpokenMove(START, [said], "ja")).toEqual(move(san));
    });

    it.each(["Nights", "Siri", "シーズ"])(
      "does not infer a square from %j",
      (fragment) => {
        expect(matchSpokenMove(START, [fragment], "ja")).toEqual({
          kind: "none",
        });
      },
    );

    it("reads に as rank 2 where a rank belongs", () => {
      const afterE4E5 =
        "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
      expect(matchSpokenMove(afterE4E5, ["ナイトイーに"], "ja")).toEqual(
        move("Ne2"),
      );
    });

    it("reads a capture and an origin", () => {
      expect(matchSpokenMove(PAWN_TENSION, ["イーテイクd5"], "ja")).toEqual(
        move("exd5"),
      );
      expect(matchSpokenMove(TWO_KNIGHTS, ["ナイトビーd2"], "ja")).toEqual(
        move("Nbd2"),
      );
    });

    it.each([
      ["キングサイドキャスリング", "O-O"],
      ["ショートキャスリング", "O-O"],
      ["クイーンサイドキャスリング", "O-O-O"],
      ["ロングキャスリング", "O-O-O"],
    ])("reads %j as %s", (said, san) => {
      expect(matchSpokenMove(BOTH_CASTLINGS, [said], "ja")).toEqual(move(san));
    });

    it("reads a promotion", () => {
      expect(matchSpokenMove(PROMOTION, ["e8クイーン"], "ja")).toEqual(
        move("e8=Q+"),
      );
      expect(
        matchSpokenMove(PROMOTION, ["イーハチ ナイトにプロモーション"], "ja"),
      ).toEqual(move("e8=N"));
    });
  });

  describe("Spanish", () => {
    it.each([
      ["e4", "e4"],
      ["peón e cuatro", "e4"],
      ["caballo f3", "Nf3"],
      ["Caballo a f3", "Nf3"],
      ["caballo de g1 a f3", "Nf3"],
      ["caballo efe tres", "Nf3"],
    ])("reads %j from the starting position as %s", (said, san) => {
      expect(matchSpokenMove(START, [said], "es")).toEqual(move(san));
    });

    it("still reads a and de as files", () => {
      expect(matchSpokenMove(START, ["a 4"], "es")).toEqual(move("a4"));
      expect(matchSpokenMove(START, ["de cuatro"], "es")).toEqual(move("d4"));
    });

    it("reads captures, castling and promotion", () => {
      expect(matchSpokenMove(PAWN_TENSION, ["e por d5"], "es")).toEqual(
        move("exd5"),
      );
      expect(matchSpokenMove(BOTH_CASTLINGS, ["enroque corto"], "es")).toEqual(
        move("O-O"),
      );
      expect(matchSpokenMove(BOTH_CASTLINGS, ["enroque largo"], "es")).toEqual(
        move("O-O-O"),
      );
      expect(matchSpokenMove(PROMOTION, ["e8 dama"], "es")).toEqual(
        move("e8=Q+"),
      );
    });
  });

  describe("English names in another app language", () => {
    // After 1.e4 e5 2.Nf3 Nc6: the bishop and the c-pawn can both reach c4.
    const BISHOP_OR_C_PAWN =
      "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

    it.each(["ja", "es", "pt-BR"] as const)(
      "reads the piece the AI's voice names, in %s",
      (locale) => {
        expect(matchSpokenMove(START, ["knight f3"], locale)).toEqual(
          move("Nf3"),
        );
        expect(
          matchSpokenMove(BISHOP_OR_C_PAWN, ["Bishop C4"], locale),
        ).toEqual(move("Bc4"));
        expect(
          matchSpokenMove(BOTH_CASTLINGS, ["castles kingside"], locale),
        ).toEqual(move("O-O"));
        expect(
          matchSpokenMove(BOTH_CASTLINGS, ["castles queenside"], locale),
        ).toEqual(move("O-O-O"));
      },
    );
  });

  describe("words nothing explains", () => {
    const unsure = (san: string) => ({ kind: "move", san, unsure: true });

    it.each([
      ["en", "nine f3", "f3"],
      ["en", "hello e4", "e4"],
      ["ja", "無いと F3", "f3"],
      ["ja", "はい e4", "e4"],
      ["es", "cabello f3", "f3"],
      ["pt-BR", "cavala c3", "c3"],
    ] as const)(
      "in %s, marks the pawn move left of %j as unsure",
      (locale, said, san) => {
        expect(matchSpokenMove(START, [said], locale)).toEqual(unsure(san));
      },
    );

    it("trusts a move whose piece was named, whatever else was said", () => {
      expect(matchSpokenMove(START, ["um knight f3"], "en")).toEqual(
        move("Nf3"),
      );
      expect(matchSpokenMove(START, ["はい ナイト f3"], "ja")).toEqual(
        move("Nf3"),
      );
    });

    it("trusts a pawn move followed by such words", () => {
      expect(matchSpokenMove(START, ["e4 please"], "en")).toEqual(move("e4"));
    });

    it.each([
      ["en", "e takes d5"],
      ["en", "e captures d5"],
      ["ja", "イーをd5"],
      ["ja", "e テイク d5"],
      ["es", "e por d5"],
      ["es", "e captura d5"],
      ["pt-BR", "e por d5"],
      ["pt-BR", "e toma d5"],
    ] as const)(
      "in %s, counts the words of %j as said around a move",
      (locale, said) => {
        const match = matchSpokenMove(PAWN_TENSION, [said], locale);
        expect(match).toMatchObject({ kind: "move" });
        expect(match).not.toHaveProperty("unsure");
      },
    );

    it("takes a later transcript that explains every word", () => {
      expect(matchSpokenMove(START, ["nine f3", "knight f3"], "en")).toEqual(
        move("Nf3"),
      );
    });

    it("uses distinct alternatives only to suggest a contested move", () => {
      expect(
        matchSpokenMove(START, ["f3", "ナイト f3", "knight f3"], "ja"),
      ).toEqual(unsure("Nf3"));
      expect(
        matchSpokenMove(START, ["f3", "Knight f3", "knight f3"], "en"),
      ).toEqual(unsure("f3"));
      expect(matchSpokenMove(START, ["pawn f3", "knight f3"], "en")).toEqual(
        move("f3"),
      );
      expect(matchSpokenMove(START, ["f2 f3", "knight f3"], "en")).toEqual(
        move("f3"),
      );
      expect(matchSpokenMove(START, ["nine f3", "e4"], "en")).toEqual(
        unsure("f3"),
      );
    });

    it("holds a pawn when two knights could explain a competing transcript", () => {
      const fen = "4k3/8/8/8/8/8/5P1N/4K1N1 w - - 0 1";
      expect(matchSpokenMove(fen, ["f3", "knight f3"], "en")).toEqual(
        unsure("f3"),
      );
    });

    it("keeps the unsure move when no transcript is sure", () => {
      expect(matchSpokenMove(START, ["nine f3", "mine f3"], "en")).toEqual(
        unsure("f3"),
      );
    });
  });

  describe("Brazilian Portuguese", () => {
    it.each([
      ["e4", "e4"],
      ["peão e quatro", "e4"],
      ["cavalo f3", "Nf3"],
      ["cavalo de g1 a f3", "Nf3"],
      ["cavalo efe três", "Nf3"],
    ])("reads %j from the starting position as %s", (said, san) => {
      expect(matchSpokenMove(START, [said], "pt-BR")).toEqual(move(san));
    });

    it("reads captures, castling and promotion", () => {
      expect(matchSpokenMove(PAWN_TENSION, ["e por d5"], "pt-BR")).toEqual(
        move("exd5"),
      );
      expect(
        matchSpokenMove(BOTH_CASTLINGS, ["roque pequeno"], "pt-BR"),
      ).toEqual(move("O-O"));
      expect(
        matchSpokenMove(BOTH_CASTLINGS, ["roque grande"], "pt-BR"),
      ).toEqual(move("O-O-O"));
      expect(matchSpokenMove(PROMOTION, ["e8 dama"], "pt-BR")).toEqual(
        move("e8=Q+"),
      );
    });
  });
});

describe("spokenAttemptText", () => {
  it.each([
    ["ja", "エー ワン", "a1"],
    ["ja", "ナイト エフ シックス", "knight f6"],
    ["ja", "イー エイト クイーン", "e8 queen"],
    ["es", "caballo f6", "knight f6"],
    ["pt-BR", "cavalo f6", "knight f6"],
    ["en", "e2 e5", "e2 e5"],
    ["en", "hello there", null],
  ] as const)("reads %s %s in English", (locale, heard, expected) => {
    expect(spokenAttemptText(heard, locale)).toBe(expected);
  });
});
