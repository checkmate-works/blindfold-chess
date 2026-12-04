import QRCode from 'qrcode';

/** The shape of a QR code, as an SVG path. */
export interface QrCodePath {
  /** Modules along one side, excluding the quiet zone. */
  readonly size: number;
  /** A `d` attribute drawing every dark module as a 1×1 square. */
  readonly d: string;
}

/**
 * Encode a string as a QR code and return its dark modules as an SVG path.
 *
 * `qrcode`'s own `toString({ type: 'svg' })` hands back a markup string, which
 * a React component can only render through `dangerouslySetInnerHTML`.
 * Building the path from the module matrix (`QRCode.create`) keeps the whole
 * thing in JSX, so a Server Component can emit it statically and ship no
 * JavaScript for it.
 *
 * Error correction is M (~15%). Nothing here is printed or exposed to dirt or
 * tearing, so the extra redundancy buys only tolerance to the angle a phone
 * camera reads the screen at — which L does noticeably worse.
 *
 * @param text - the string to encode (a URL)
 * @returns the module count and the path
 */
export function buildQrCodePath(text: string): QrCodePath {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const segments: string[] = [];
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) {
        segments.push(`M${col} ${row}h1v1h-1z`);
      }
    }
  }
  return { size: modules.size, d: segments.join('') };
}
