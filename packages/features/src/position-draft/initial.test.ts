import { describe, expect, it } from "vitest";

import { resolveInitialPositionDraft } from "./initial";
import { emptyPositionDraftPayload, positionDraftPayloadKey } from "./payload";
import type { PositionDraftPayload } from "./types";

function payload(title: string): PositionDraftPayload {
  return { ...emptyPositionDraftPayload(), title };
}

const server = { revision: 7, payload: payload("On the server") };

describe("resolveInitialPositionDraft", () => {
  it("opens the server's copy when nothing is kept on the device", () => {
    expect(resolveInitialPositionDraft(server, null)).toEqual({
      payload: server.payload,
      revision: 7,
      saveOnMount: false,
    });
  });

  it("opens the server's copy without saving when the device holds the same content", () => {
    expect(
      resolveInitialPositionDraft(server, {
        baseRevision: 3,
        payload: payload("On the server"),
      }),
    ).toEqual({ payload: server.payload, revision: 7, saveOnMount: false });
  });

  it("resends content kept on the device on top of the revision it was edited from", () => {
    const local = { baseRevision: 7, payload: payload("Unsaved edit") };
    expect(resolveInitialPositionDraft(server, local)).toEqual({
      payload: local.payload,
      revision: 7,
      saveOnMount: true,
    });
  });

  it("keeps an older base revision so the first save surfaces as a conflict", () => {
    const local = { baseRevision: 5, payload: payload("Unsaved edit") };
    expect(resolveInitialPositionDraft(server, local)).toEqual({
      payload: local.payload,
      revision: 5,
      saveOnMount: true,
    });
  });

  it("saves on top of the server's copy when it is this device's own unanswered save", () => {
    const local = {
      baseRevision: 6,
      payload: payload("Edited on since"),
      unansweredKeys: [positionDraftPayloadKey(server.payload)],
    };
    expect(resolveInitialPositionDraft(server, local)).toEqual({
      payload: local.payload,
      revision: 7,
      saveOnMount: true,
    });
  });

  it("keeps the newer base revision over an older copy with the same content as an unanswered save", () => {
    const local = {
      baseRevision: 8,
      payload: payload("Edited on since"),
      unansweredKeys: [positionDraftPayloadKey(server.payload)],
    };
    expect(resolveInitialPositionDraft(server, local).revision).toBe(8);
  });

  it("still surfaces a conflict when the server holds none of the unanswered saves", () => {
    const local = {
      baseRevision: 6,
      payload: payload("Edited on since"),
      unansweredKeys: [positionDraftPayloadKey(payload("Never arrived"))],
    };
    expect(resolveInitialPositionDraft(server, local).revision).toBe(6);
  });

  it("saves content of a draft that had no server revision on top of the current one", () => {
    const local = { baseRevision: null, payload: payload("Written offline") };
    expect(resolveInitialPositionDraft(server, local)).toEqual({
      payload: local.payload,
      revision: 7,
      saveOnMount: true,
    });
  });
});
