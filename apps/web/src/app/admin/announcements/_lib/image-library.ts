/**
 * The site's own raster images an announcement can show, offered as
 * thumbnails by the editor's image dialog so that nobody has to remember a
 * path: every `.webp` / `.png` / `.jpg` under `apps/web/public/images`, with
 * its pixel size (the dialog uses it to suggest the phone frame for a tall
 * screenshot).
 *
 * It is a written-out list rather than a directory read because `public/`
 * is served by the CDN and is not on the server's filesystem at runtime.
 * `image-library.test.ts` compares it with the directory and prints the
 * list to paste when an image was added, removed or resized.
 */
export type LibraryImage = { src: string; width: number; height: number };

export const ANNOUNCEMENT_IMAGE_LIBRARY: readonly LibraryImage[] = [
  { src: '/images/android-beta/app-dojo-en.webp', width: 540, height: 995 },
  { src: '/images/android-beta/app-dojo-es.webp', width: 540, height: 995 },
  { src: '/images/android-beta/app-dojo-ja.webp', width: 540, height: 995 },
  { src: '/images/android-beta/app-dojo-pt-BR.webp', width: 540, height: 995 },
  { src: '/images/android-beta/app-voice-en.webp', width: 540, height: 1032 },
  { src: '/images/android-beta/google-group-join-button.webp', width: 684, height: 404 },
  { src: '/images/articles/satellite-vs-simplified-map.png', width: 1536, height: 1024 },
  { src: '/images/articles/screenshots/board-tab.png', width: 788, height: 1284 },
  { src: '/images/articles/screenshots/kings-indian-pawn-structure.png', width: 960, height: 958 },
  { src: '/images/articles/screenshots/single-colored-pieces.png', width: 790, height: 1498 },
  {
    src: '/images/articles/screenshots/squares-in-algebraic-notation.png',
    width: 404,
    height: 402,
  },
  { src: '/images/articles/screenshots/stones-as-pieces.png', width: 786, height: 906 },
  { src: '/images/banners/banner1.webp', width: 960, height: 208 },
  { src: '/images/banners/banner2.webp', width: 400, height: 400 },
  { src: '/images/certificate-frame.webp', width: 768, height: 512 },
  { src: '/images/challenge.webp', width: 1536, height: 1024 },
  { src: '/images/chessboard.webp', width: 1536, height: 1024 },
  { src: '/images/engines/maia.png', width: 915, height: 667 },
  { src: '/images/engines/stockfish.png', width: 128, height: 128 },
  { src: '/images/topic.webp', width: 1536, height: 1024 },
];

/**
 * Whether an image is shaped like a phone screenshot: at least 1.5 times as
 * tall as it is wide (a 16:9 phone is 1.78, a tablet in portrait 1.33).
 */
export function isPhoneShaped({ width, height }: { width: number; height: number }): boolean {
  return height >= width * 1.5;
}
