import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import { Screen } from "../../components";
import { ThemePicker } from "./ThemePicker";
import {
  composeSessions,
  useRequireComposeSession,
} from "./use-compose-session";

/**
 * Compose Themes (問題のテーマ): the themes the problem being written is
 * tagged with. The draft saves itself, so each tap is kept at once.
 */
export function ComposeThemesScreen({ kind }: { kind: PositionDraftKind }) {
  const state = useRequireComposeSession(kind);
  if (state === null) return <Screen edges={["bottom"]}>{null}</Screen>;
  return (
    <ThemePicker
      selected={state.payload.themeIds}
      onChange={(themeIds) =>
        composeSessions[kind].update({ themeIds: [...themeIds] })
      }
    />
  );
}
