/**
 * The address of an image the app does not bundle, or null when the app
 * cannot draw it.
 *
 * An announcement's body comes from the server and names its images the way
 * the web page does: a path on the web app (`/images/android-beta/x.webp`)
 * or a full `https://` URL (an uploaded image in Storage). A path is
 * resolved against `origin`, the web app that served the body. An SVG is
 * refused because React Native's `Image` cannot decode one (the learn
 * articles' SVG figures are bundled and drawn by `SvgXml` instead), and
 * plain `http://` because iOS blocks it.
 */
export function remoteImageUri(src: string, origin: string): string | null {
  if (/\.svg(\?|#|$)/i.test(src)) return null;
  if (src.startsWith("https://")) return src;
  if (src.startsWith("/") && !src.startsWith("//")) {
    return `${origin.replace(/\/$/, "")}${src}`;
  }
  return null;
}

/**
 * The drawn size of one phone-framed screenshot: as tall as `maxHeight`
 * unless that would make it wider than its share of the row, in which case
 * it is as wide as that share. `aspect` is width / height of the image.
 */
export function phoneScreenshotSize(
  aspect: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  const height = Math.min(maxHeight, maxWidth / aspect);
  return { width: height * aspect, height };
}
