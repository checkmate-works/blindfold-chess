import { getTranslations } from 'next-intl/server';
import { ImageResponse } from 'next/og';

import {
  resolveLosingColor,
  resolveTerminationMark,
} from '@blindfold-chess/features/board-display';
import { isCheckmateFen, replayMoves } from '@blindfold-chess/features/chess-core';

import { renderBoardSvg } from '@/lib/board-svg/render-board-svg';
import { getGameById } from '@/lib/db/games-read';
import { playSettingsToThumbnailDisplay } from '@/lib/games/play-settings-thumbnail';
import { loadOgFonts } from '@/lib/og/load-og-fonts';
import { resolveNullableAuthorName } from '@/lib/users/display-name';
import { UUID_RE } from '@/lib/validations/uuid';

import type { Locale } from '@/app/[locale]/_lib/types';

import { buildGameOgDescription } from './_lib/page-metadata';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Shared game';

const CARD_BG = '#161512';
const BRAND_COLOR = '#7f7f7f';
const TITLE_COLOR = '#fafafa';
const BODY_COLOR = '#bababa';
const BADGE_BG = '#2b2926';

/**
 * The blindfold badge's mark: react-icons' `FaEyeSlash`, the icon the shared
 * game page shows beside the same setting, written out as a path because
 * satori draws only plain elements. An emoji here was not drawn from the
 * font: satori fetched a Twemoji image from a CDN on every render, so the
 * card depended on that host and showed a different face than the page.
 */
const EYE_SLASH_VIEWBOX = '0 0 640 512';
const EYE_SLASH_PATH =
  'M320 400c-75.85 0-137.25-58.71-142.9-133.11L72.2 185.82c-13.79 17.3-26.48 35.59-36.72 55.59a32.35 32.35 0 0 0 0 29.19C89.71 376.41 197.07 448 320 448c26.91 0 52.87-4 77.89-10.46L346 397.39a144.13 144.13 0 0 1-26 2.61zm313.82 58.1l-110.55-85.44a331.25 331.25 0 0 0 81.25-102.07 32.35 32.35 0 0 0 0-29.19C550.29 135.59 442.93 64 320 64a308.15 308.15 0 0 0-147.32 37.7L45.46 3.37A16 16 0 0 0 23 6.18L3.37 31.45A16 16 0 0 0 6.18 53.9l588.36 454.73a16 16 0 0 0 22.46-2.81l19.64-25.27a16 16 0 0 0-2.82-22.45zm-183.72-142l-39.3-30.38A94.75 94.75 0 0 0 416 256a94.76 94.76 0 0 0-121.31-92.21A47.65 47.65 0 0 1 304 192a46.64 46.64 0 0 1-1.54 10l-73.61-56.89A142.31 142.31 0 0 1 320 112a143.92 143.92 0 0 1 144 144c0 21.63-5.29 41.79-13.9 60.11z';
const BOARD_SIZE = 512;
const PADDING = 48;

type Props = { params: Promise<{ locale: Locale; id: string }> };

export default async function Image({ params }: Props) {
  const { locale, id } = await params;

  if (!UUID_RE.test(id)) {
    return new Response('Not Found', { status: 404 });
  }
  const detail = await getGameById(id);
  if (!detail) {
    return new Response('Not Found', { status: 404 });
  }
  const { game, author } = detail;

  const positions = replayMoves(game.moves, game.startingFen ?? undefined);
  const lastPosition = positions[positions.length - 1];
  const flipped = game.playerColor === 'black';

  const boardSvg = renderBoardSvg({
    fen: lastPosition.fen,
    size: BOARD_SIZE,
    flipped,
    lastMove: lastPosition.lastMove ?? null,
    // The card shows the position the game ended on, so it carries the same
    // end-of-game badge as the replay it links to — otherwise a resigned game
    // previews as an ordinary midgame position.
    terminationMark: resolveTerminationMark({
      fen: lastPosition.fen,
      losingColor: resolveLosingColor(game.result, game.playerColor),
      isCheckmate: isCheckmateFen(lastPosition.fen),
    }),
  });
  const boardDataUri = `data:image/svg+xml;base64,${Buffer.from(boardSvg).toString('base64')}`;

  const [t, tCommon, summary] = await Promise.all([
    getTranslations({ locale, namespace: 'sharedGames' }),
    getTranslations({ locale, namespace: 'Common' }),
    buildGameOgDescription({ locale, game }),
  ]);

  const authorName = resolveNullableAuthorName(
    { authorId: game.authorId, profile: author },
    { anonymous: tCommon('anonymousUser'), deleted: tCommon('deletedUser') }
  );
  const blindfoldDisplay = playSettingsToThumbnailDisplay(game.playSettings, game.playerColor);
  const siteName = (await getTranslations({ locale, namespace: 'metadata' }))('siteName');

  const panelText = [
    siteName,
    game.title,
    authorName,
    summary,
    blindfoldDisplay && t('detail.ogBlindfoldBadge'),
  ]
    .filter(Boolean)
    .join(' ');
  // '…' (U+2026) is always requested too: satori silently appends it to a
  // `lineClamp`-truncated title, even though it never appears in `panelText`
  // itself — without its glyph in the subset, the clamped title's last
  // character renders as tofu instead of an ellipsis.
  const fonts = await loadOgFonts(`${panelText}…`);

  const board = (
    <img
      src={boardDataUri}
      width={BOARD_SIZE}
      height={BOARD_SIZE}
      alt=""
      style={{ display: 'flex', borderRadius: 8 }}
    />
  );

  // No usable fonts (e.g. Google Fonts unreachable) — a text-bearing layout
  // would render as tofu, so fall back to a board-only card instead of
  // failing the whole image.
  if (fonts.length === 0) {
    return new ImageResponse(
      <div
        style={{
          display: 'flex',
          width: size.width,
          height: size.height,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: CARD_BG,
        }}
      >
        {board}
      </div>,
      {
        ...size,
        headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' },
      }
    );
  }

  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        width: size.width,
        height: size.height,
        padding: PADDING,
        backgroundColor: CARD_BG,
        fontFamily: 'Noto Sans JP',
      }}
    >
      {board}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          marginLeft: PADDING,
          flex: 1,
          minWidth: 0,
        }}
      >
        <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, color: BRAND_COLOR }}>
          {siteName}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            style={{
              display: 'block',
              lineClamp: 2,
              fontSize: 48,
              fontWeight: 700,
              lineHeight: 1.25,
              color: TITLE_COLOR,
            }}
          >
            {game.title}
          </div>
          <div style={{ display: 'flex', fontSize: 24, color: BODY_COLOR }}>{authorName}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', fontSize: 24, color: BODY_COLOR }}>{summary}</div>
          {blindfoldDisplay && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                width: 'fit-content',
                padding: '8px 20px',
                borderRadius: 999,
                backgroundColor: BADGE_BG,
                color: BODY_COLOR,
                fontSize: 22,
              }}
            >
              <svg
                width={28}
                height={22}
                viewBox={EYE_SLASH_VIEWBOX}
                fill={BODY_COLOR}
                style={{ marginRight: 12 }}
              >
                <path d={EYE_SLASH_PATH} />
              </svg>
              {t('detail.ogBlindfoldBadge')}
            </div>
          )}
        </div>
      </div>
    </div>,
    {
      ...size,
      fonts,
      // Immutable would be wrong: `moves`/`result` never change, but the
      // author can edit `title` at any time.
      headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' },
    }
  );
}
