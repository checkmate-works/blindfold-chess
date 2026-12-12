/**
 * New Game from PGN (PGNからインポート, `/games/new/pgn`)
 *
 * @description
 * Starts an AI game from a pasted PGN, with a help tour over the PGN input, engine and skill-level selectors.
 */
import { createNewGamePage } from '../_lib/create-new-game-page';
import { PgnGameForm } from './_components/PgnGameForm';

const { generateStaticParams, generateMetadata, Page } = createNewGamePage({
  titleKey: 'newGame.pgnPageTitle',
  path: 'games/new/pgn',
  buildLeadingHelpSteps: (tNewGame) => [
    {
      targetId: 'pgn-input',
      title: tNewGame('pgnPageTitle'),
      description: tNewGame('helpPgnIntroDescription'),
      side: 'bottom',
      align: 'center',
    },
  ],
  renderForm: ({ locale, maiaAccess }) => <PgnGameForm locale={locale} maiaAccess={maiaAccess} />,
});

export const dynamic = 'force-dynamic';
export { generateStaticParams, generateMetadata };
export default Page;
