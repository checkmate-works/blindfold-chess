import Image from 'next/image';

type Props = {
  alt: string;
  size: number;
  className?: string;
  preload?: boolean;
};

/**
 * Brand Logo (ロゴ)
 *
 * The logo is navy line art with cream fills; on the dark page its navy
 * outline all but disappears, so dark mode shows `/logo-dark.png` (cream
 * lines, fills left transparent) instead. Both images are rendered and the
 * `.dark` class on `<html>` picks one, so the swap needs no client JavaScript
 * and follows the theme bootstrap script before hydration.
 *
 * `/logo.png` alone stays the logo for Open Graph, X cards and JSON-LD,
 * where the viewer's theme is unknown.
 */
export function BrandLogo({ alt, size, className = '', preload }: Props) {
  return (
    <>
      <Image
        src="/logo.png"
        alt={alt}
        width={size}
        height={size}
        className={`block dark:hidden ${className}`}
        preload={preload}
      />
      <Image
        src="/logo-dark.png"
        alt={alt}
        width={size}
        height={size}
        className={`hidden dark:block ${className}`}
        preload={preload}
      />
    </>
  );
}
