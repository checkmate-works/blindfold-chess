import { GamePreferencesProvider } from '@/app/[locale]/_contexts/GamePreferencesContext';

type Props = { children: React.ReactNode };

/**
 * Board-theme preferences for the articles subtree. A Markdown article body
 * can embed interactive `demo:` boards (`MarkdownDemoImage`), and the
 * coordinate demo reads the board theme through `useGamePreferences`, which
 * throws without this provider.
 *
 * Written out rather than re-exporting `GamePreferencesLayout` so the
 * provider token stays visible to `game-preferences-coverage.test.ts`.
 */
export default function ArticlesLayout({ children }: Props) {
  return <GamePreferencesProvider>{children}</GamePreferencesProvider>;
}
