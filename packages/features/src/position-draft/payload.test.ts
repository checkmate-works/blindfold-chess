import { describe, expect, it } from "vitest";

import { MAX_SOLUTION_MOVES } from "../puzzle/limits";

import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_DRAFT_MAX_TAG_IDS,
  POSITION_DRAFT_PAYLOAD_MAX_BYTES,
  POSITION_FEN_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
  PUZZLE_NOTE_MAX_LENGTH,
  PUZZLE_SAN_MAX_LENGTH,
} from "./limits";
import {
  emptyPositionDraftPayload,
  positionDraftPayloadKey,
  readPositionDraftPayload,
  readPositionDraftPayloadWithConfig,
  utf8ByteLength,
  validatePositionDraftPayloadForWrite,
  validatePositionDraftPayloadForWriteWithConfig,
  type PositionDraftMigrationConfig,
} from "./payload";
import { isPositionDraftKind, type PositionDraftPayload } from "./types";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function puzzlePayload(
  overrides: Partial<PositionDraftPayload> = {},
): PositionDraftPayload {
  return {
    version: 1,
    fen: START_FEN,
    title: "Mate in one",
    description: "White to move",
    themeIds: ["t1", "t2"],
    chunkIds: ["c1"],
    forkedFromId: null,
    solution: [{ san: "e4", note: "" }],
    ...overrides,
  };
}

/**
 * A made-up version 0 that stored the solution as parallel `moves` / `notes`
 * arrays, with the step that upgrades it to version 1.
 */
const V0_TO_V1: PositionDraftMigrationConfig = {
  currentVersion: 1,
  migrations: {
    0: (raw) => {
      const { moves, notes, ...rest } = raw as {
        moves: string[];
        notes: string[];
      } & Record<string, unknown>;
      return {
        ...rest,
        version: 1,
        solution: moves.map((san, i) => ({ san, note: notes[i] ?? "" })),
      };
    },
  },
};

describe("isPositionDraftKind", () => {
  it("accepts the two kinds and nothing else", () => {
    expect(isPositionDraftKind("memory")).toBe(true);
    expect(isPositionDraftKind("puzzle")).toBe(true);
    expect(isPositionDraftKind("game")).toBe(false);
    expect(isPositionDraftKind(undefined)).toBe(false);
  });
});

describe("readPositionDraftPayload", () => {
  it("reads a current-version payload", () => {
    expect(readPositionDraftPayload("puzzle", puzzlePayload())).toEqual({
      status: "ok",
      payload: puzzlePayload(),
    });
  });

  it("returns a copy that does not share arrays with the stored value", () => {
    const raw = puzzlePayload();
    const result = readPositionDraftPayload("puzzle", raw);
    if (result.status !== "ok") throw new Error("expected ok");
    result.payload.themeIds.push("t3");
    result.payload.solution[0]!.note = "changed";
    expect(raw.themeIds).toEqual(["t1", "t2"]);
    expect(raw.solution[0]!.note).toBe("");
  });

  it("accepts an empty draft, including an empty FEN", () => {
    expect(
      readPositionDraftPayload("memory", emptyPositionDraftPayload()).status,
    ).toBe("ok");
  });

  it("accepts an illegal position, since a draft is unfinished", () => {
    expect(
      readPositionDraftPayload("puzzle", puzzlePayload({ fen: "not a fen" }))
        .status,
    ).toBe("ok");
  });

  it("keeps a draft written by a newer app unreadable instead of dropping it", () => {
    expect(
      readPositionDraftPayload("puzzle", { ...puzzlePayload(), version: 2 }),
    ).toEqual({ status: "unreadable", reason: "newerVersion" });
  });

  it("reports a newer version without checking its unknown shape", () => {
    expect(
      readPositionDraftPayload("puzzle", { version: 7, somethingNew: true }),
    ).toEqual({ status: "unreadable", reason: "newerVersion" });
  });

  it.each([
    ["a missing version", { ...puzzlePayload(), version: undefined }],
    ["a string version", { ...puzzlePayload(), version: "1" }],
    ["a fractional version", { ...puzzlePayload(), version: 1.5 }],
    ["a non-object", "payload"],
    ["null", null],
    ["an array", [puzzlePayload()]],
  ])("treats %s as invalid", (_label, raw) => {
    expect(readPositionDraftPayload("puzzle", raw)).toEqual({
      status: "unreadable",
      reason: "invalid",
    });
  });

  it("treats an older version with no migration step as invalid", () => {
    expect(
      readPositionDraftPayload("puzzle", { ...puzzlePayload(), version: 0 }),
    ).toEqual({ status: "unreadable", reason: "invalid" });
  });

  it.each<[string, Record<string, unknown>]>([
    ["an unknown key", { ...puzzlePayload(), sideToMove: "w" }],
    ["a missing key", (({ chunkIds: _c, ...rest }) => rest)(puzzlePayload())],
    ["a non-string title", { ...puzzlePayload(), title: 3 }],
    ["a non-array themeIds", { ...puzzlePayload(), themeIds: "t1" }],
    ["a non-string tag id", { ...puzzlePayload(), chunkIds: [1] }],
    ["a numeric forkedFromId", { ...puzzlePayload(), forkedFromId: 5 }],
    [
      "a null note",
      { ...puzzlePayload(), solution: [{ san: "e4", note: null }] },
    ],
    [
      "an unknown key on a move",
      { ...puzzlePayload(), solution: [{ san: "e4", note: "", ply: 1 }] },
    ],
  ])("treats a payload with %s as invalid", (_label, raw) => {
    expect(readPositionDraftPayload("puzzle", raw)).toEqual({
      status: "unreadable",
      reason: "invalid",
    });
  });

  it("refuses a solution on a position-memory draft", () => {
    expect(readPositionDraftPayload("memory", puzzlePayload())).toEqual({
      status: "unreadable",
      reason: "invalid",
    });
    expect(
      readPositionDraftPayload("memory", puzzlePayload({ solution: [] }))
        .status,
    ).toBe("ok");
  });

  it("accepts a forkedFromId string", () => {
    expect(
      readPositionDraftPayload("puzzle", puzzlePayload({ forkedFromId: "p1" }))
        .status,
    ).toBe("ok");
  });

  describe("length limits", () => {
    const cases: Array<
      [string, (n: number) => Partial<PositionDraftPayload>, number]
    > = [
      ["fen", (n) => ({ fen: "a".repeat(n) }), POSITION_FEN_MAX_LENGTH],
      ["title", (n) => ({ title: "a".repeat(n) }), POSITION_TITLE_MAX_LENGTH],
      [
        "description",
        (n) => ({ description: "a".repeat(n) }),
        POSITION_DESCRIPTION_MAX_LENGTH,
      ],
      [
        "themeIds",
        (n) => ({ themeIds: Array.from({ length: n }, (_, i) => `t${i}`) }),
        POSITION_DRAFT_MAX_TAG_IDS,
      ],
      [
        "chunkIds",
        (n) => ({ chunkIds: Array.from({ length: n }, (_, i) => `c${i}`) }),
        POSITION_DRAFT_MAX_TAG_IDS,
      ],
      [
        "solution",
        (n) => ({
          solution: Array.from({ length: n }, () => ({ san: "e4", note: "" })),
        }),
        MAX_SOLUTION_MOVES,
      ],
      [
        "san",
        (n) => ({ solution: [{ san: "a".repeat(n), note: "" }] }),
        PUZZLE_SAN_MAX_LENGTH,
      ],
      [
        "note",
        (n) => ({ solution: [{ san: "e4", note: "a".repeat(n) }] }),
        PUZZLE_NOTE_MAX_LENGTH,
      ],
    ];

    it.each(cases)(
      "accepts %s at its limit and refuses one over",
      (_field, build, max) => {
        expect(
          readPositionDraftPayload("puzzle", puzzlePayload(build(max))).status,
        ).toBe("ok");
        expect(
          readPositionDraftPayload("puzzle", puzzlePayload(build(max + 1))),
        ).toEqual({ status: "unreadable", reason: "invalid" });
      },
    );
  });

  describe("migration chain", () => {
    const v0 = {
      version: 0,
      fen: START_FEN,
      title: "Old",
      description: "",
      themeIds: [],
      chunkIds: [],
      forkedFromId: null,
      moves: ["e4", "e5"],
      notes: ["best", ""],
    };

    it("reads an older version through the migration chain", () => {
      expect(
        readPositionDraftPayloadWithConfig("puzzle", v0, V0_TO_V1),
      ).toEqual({
        status: "ok",
        payload: {
          version: 1,
          fen: START_FEN,
          title: "Old",
          description: "",
          themeIds: [],
          chunkIds: [],
          forkedFromId: null,
          solution: [
            { san: "e4", note: "best" },
            { san: "e5", note: "" },
          ],
        },
      });
    });

    it("checks the migrated result against the current shape", () => {
      expect(
        readPositionDraftPayloadWithConfig(
          "puzzle",
          { ...v0, extra: 1 },
          V0_TO_V1,
        ),
      ).toEqual({ status: "unreadable", reason: "invalid" });
    });

    it("treats a version below the first migration step as invalid", () => {
      expect(
        readPositionDraftPayloadWithConfig(
          "puzzle",
          { ...v0, version: -1 },
          V0_TO_V1,
        ),
      ).toEqual({ status: "unreadable", reason: "invalid" });
    });
  });
});

describe("validatePositionDraftPayloadForWrite", () => {
  it("accepts a current payload and returns its version", () => {
    expect(
      validatePositionDraftPayloadForWrite("puzzle", puzzlePayload()),
    ).toEqual({ ok: true, version: 1 });
  });

  it("refuses a version newer than this build", () => {
    expect(
      validatePositionDraftPayloadForWrite("puzzle", {
        ...puzzlePayload(),
        version: 2,
      }),
    ).toEqual({ ok: false, error: "draftVersionUnsupported" });
  });

  it("refuses a malformed or over-limit payload as invalid", () => {
    expect(
      validatePositionDraftPayloadForWrite("puzzle", { version: 1 }),
    ).toEqual({ ok: false, error: "draftInvalid" });
    expect(
      validatePositionDraftPayloadForWrite(
        "puzzle",
        puzzlePayload({ title: "a".repeat(POSITION_TITLE_MAX_LENGTH + 1) }),
      ),
    ).toEqual({ ok: false, error: "draftInvalid" });
    expect(
      validatePositionDraftPayloadForWrite("memory", puzzlePayload()),
    ).toEqual({ ok: false, error: "draftInvalid" });
  });

  it("returns the version an older app sent, so the row keeps it", () => {
    expect(
      validatePositionDraftPayloadForWriteWithConfig(
        "memory",
        {
          version: 0,
          fen: "",
          title: "",
          description: "",
          themeIds: [],
          chunkIds: [],
          forkedFromId: null,
          moves: [],
          notes: [],
        },
        V0_TO_V1,
      ),
    ).toEqual({ ok: true, version: 0 });
  });

  it("refuses a payload whose JSON exceeds the byte limit in UTF-8", () => {
    // Each id is 3 bytes per character in UTF-8 but 1 UTF-16 unit, so the
    // payload passes every length check and only the byte count stops it.
    const id = "あ".repeat(500);
    const tags = Array.from({ length: POSITION_DRAFT_MAX_TAG_IDS }, () => id);
    const raw = puzzlePayload({ themeIds: tags, chunkIds: [] });
    expect(utf8ByteLength(JSON.stringify(raw))).toBeGreaterThan(
      POSITION_DRAFT_PAYLOAD_MAX_BYTES,
    );
    expect(JSON.stringify(raw).length).toBeLessThan(
      POSITION_DRAFT_PAYLOAD_MAX_BYTES,
    );
    expect(validatePositionDraftPayloadForWrite("puzzle", raw)).toEqual({
      ok: false,
      error: "draftTooLarge",
    });
  });

  it("accepts a payload exactly at the byte limit", () => {
    const base = puzzlePayload({ themeIds: [""], chunkIds: [] });
    const room =
      POSITION_DRAFT_PAYLOAD_MAX_BYTES - utf8ByteLength(JSON.stringify(base));
    const atLimit = puzzlePayload({
      themeIds: ["a".repeat(room)],
      chunkIds: [],
    });
    expect(utf8ByteLength(JSON.stringify(atLimit))).toBe(
      POSITION_DRAFT_PAYLOAD_MAX_BYTES,
    );
    expect(validatePositionDraftPayloadForWrite("puzzle", atLimit)).toEqual({
      ok: true,
      version: 1,
    });
    const over = puzzlePayload({
      themeIds: ["a".repeat(room + 1)],
      chunkIds: [],
    });
    expect(validatePositionDraftPayloadForWrite("puzzle", over)).toEqual({
      ok: false,
      error: "draftTooLarge",
    });
  });
});

describe("utf8ByteLength", () => {
  it("counts 1, 2, 3 and 4 byte code points", () => {
    expect(utf8ByteLength("a")).toBe(1);
    expect(utf8ByteLength("é")).toBe(2);
    expect(utf8ByteLength("あ")).toBe(3);
    expect(utf8ByteLength("♔")).toBe(3);
    expect(utf8ByteLength("😀")).toBe(4);
    expect(utf8ByteLength("\u007f\u0080߿ࠀ￿")).toBe(1 + 2 + 2 + 3 + 3);
  });

  it("counts a lone surrogate as the three-byte replacement character", () => {
    expect(utf8ByteLength("\ud800")).toBe(3);
  });
});

describe("positionDraftPayloadKey", () => {
  it("is equal for the same content built in a different key order", () => {
    const a = puzzlePayload();
    const b: PositionDraftPayload = {
      solution: [{ note: "", san: "e4" }],
      forkedFromId: null,
      chunkIds: ["c1"],
      themeIds: ["t1", "t2"],
      description: "White to move",
      title: "Mate in one",
      fen: START_FEN,
      version: 1,
    };
    expect(positionDraftPayloadKey(a)).toBe(positionDraftPayloadKey(b));
  });

  it("differs when any field differs", () => {
    const base = positionDraftPayloadKey(puzzlePayload());
    const variants: Array<Partial<PositionDraftPayload>> = [
      { fen: "8/8/8/8/8/8/8/8 w - - 0 1" },
      { title: "x" },
      { description: "x" },
      { themeIds: ["t1"] },
      { chunkIds: [] },
      { forkedFromId: "p1" },
      { solution: [{ san: "e4", note: "x" }] },
      { solution: [{ san: "d4", note: "" }] },
    ];
    for (const v of variants) {
      expect(positionDraftPayloadKey(puzzlePayload(v))).not.toBe(base);
    }
  });

  it("treats a different tag order as a change", () => {
    expect(
      positionDraftPayloadKey(puzzlePayload({ themeIds: ["t2", "t1"] })),
    ).not.toBe(positionDraftPayloadKey(puzzlePayload()));
  });

  it("does not confuse a field boundary with content", () => {
    expect(
      positionDraftPayloadKey(puzzlePayload({ title: "ab", description: "" })),
    ).not.toBe(
      positionDraftPayloadKey(puzzlePayload({ title: "a", description: "b" })),
    );
  });
});
