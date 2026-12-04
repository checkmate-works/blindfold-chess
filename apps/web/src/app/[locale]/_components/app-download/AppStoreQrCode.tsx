import { buildQrCodePath } from './qr-code-path';

/**
 * Quiet-zone width, in modules.
 *
 * The spec recommends 4. It is drawn as part of the SVG's own white plate so
 * the code stays readable whatever sits behind it (the landing page's tinted
 * section, a dark-mode footer).
 */
const QUIET_ZONE = 4;

type Props = {
  /** The URL the code opens. */
  url: string;
  /** What the code opens, for screen readers. */
  label: string;
  /** Size and border utilities (`size-*`, …). */
  className: string;
};

/**
 * A QR code that opens the app's App Store page.
 *
 * For a visitor on a desktop, who cannot tap a link with the phone they would
 * install the app on. A phone cannot scan its own screen, so whoever places
 * this hides it below `md`.
 */
export function AppStoreQrCode({ url, label, className }: Props) {
  const { size, d } = buildQrCodePath(url);
  const extent = size + QUIET_ZONE * 2;

  return (
    <svg
      role="img"
      aria-label={label}
      className={className}
      viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${extent} ${extent}`}
      shapeRendering="crispEdges"
    >
      <rect x={-QUIET_ZONE} y={-QUIET_ZONE} width={extent} height={extent} fill="#ffffff" />
      <path d={d} fill="#000000" />
    </svg>
  );
}
