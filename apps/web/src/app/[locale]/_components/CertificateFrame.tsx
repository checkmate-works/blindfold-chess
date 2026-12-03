import Image from 'next/image';

type Props = {
  children: React.ReactNode;
  className?: string;
  /**
   * Whether to preload the underlying frame image.
   * Defaults to true because the current caller (`/games/play` victory)
   * renders the frame above the fold as the page's hero.
   */
  preload?: boolean;
};

/**
 * Shared gold-bordered certificate layout. Renders the frame image and
 * centers `children` inside the safe inner area.
 *
 * Used by `VictoryCertificate` — the AI defeat result on `/games/play`.
 *
 * The percentage padding (`px-[18%] py-[22%]`) matches the engraved inner
 * margin of `certificate-frame.webp`; do not tighten it without re-checking
 * the artwork or text will overflow the engraved area.
 */
export function CertificateFrame({ children, className = '', preload = true }: Props) {
  return (
    <div className={`relative w-full ${className}`} style={{ aspectRatio: '3 / 2' }}>
      <Image
        src="/images/certificate-frame.webp"
        alt=""
        width={768}
        height={512}
        className="absolute inset-0 w-full h-full object-contain pointer-events-none"
        preload={preload}
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center px-[18%] py-[22%]">
        {children}
      </div>
    </div>
  );
}
