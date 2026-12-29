import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import { ChunkPicker } from "./ChunkPicker";
import { ComposeSignUpOffer } from "./ComposeSignUpOffer";
import {
  composeSessions,
  useRequireComposeSession,
} from "./use-compose-session";

/**
 * Compose Chunks (問題のチャンク): the chunks the problem being written is
 * linked to. The draft saves itself, so each tap is kept at once. What the
 * screen shows of other members, and under which rules, is in `ChunkPicker`.
 */
export function ComposeChunksScreen({ kind }: { kind: PositionDraftKind }) {
  const state = useRequireComposeSession(kind);
  return (
    <ChunkPicker
      selected={state?.payload.chunkIds ?? null}
      onChange={(chunkIds) =>
        composeSessions[kind].update({ chunkIds: [...chunkIds] })
      }
      signUpOffer={<ComposeSignUpOffer kind={kind} />}
    />
  );
}
