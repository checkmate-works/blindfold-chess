import { readPositionDraftPayload } from "./payload";
import type { PositionDraftKind, PositionDraftSummary } from "./types";

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  // An unparseable string is passed through rather than thrown on: the list
  // should still show the draft, and the value is only displayed.
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

/**
 * The list row of a stored draft. The payload goes through
 * `readPositionDraftPayload` like every read; a row it cannot read is still
 * summarised, with `readable: false` and the reason, so the list shows the
 * draft as one this app cannot open instead of hiding the user's work.
 * An empty title or FEN becomes `null`, so the list can show its placeholder.
 */
export function summarizePositionDraft(row: {
  id: string;
  kind: PositionDraftKind;
  revision: number;
  updatedAt: Date | string;
  payload: unknown;
}): PositionDraftSummary {
  const read = readPositionDraftPayload(row.kind, row.payload);
  const base = {
    id: row.id,
    kind: row.kind,
    revision: row.revision,
    updatedAt: toIsoString(row.updatedAt),
  };
  if (read.status === "unreadable") {
    return {
      ...base,
      title: null,
      fen: null,
      readable: false,
      unreadableReason: read.reason,
    };
  }
  return {
    ...base,
    title: read.payload.title === "" ? null : read.payload.title,
    fen: read.payload.fen === "" ? null : read.payload.fen,
    readable: true,
    unreadableReason: null,
  };
}
