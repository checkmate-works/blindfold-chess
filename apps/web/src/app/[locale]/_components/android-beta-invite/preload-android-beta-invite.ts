import { getImageProps } from 'next/image';

/**
 * The `sizes` of every slide's screenshot. The modal renders with it and the
 * preload below requests with it, so both resolve to the same optimised URL
 * and the modal's `<img>` finds the preloaded file in the browser's cache.
 */
export const SLIDE_IMAGE_SIZES = '160px';

type SlideImage = { src: string; width: number; height: number };

let preloading: Promise<void> | undefined;

/**
 * Fetch the modal's code and decode its first screenshot, ahead of the
 * modal opening. Without this both requests only start once the modal is on
 * screen, and the visitor watches an empty grey frame for a second or two
 * before the screenshot arrives.
 *
 * Started at most once per page load; later calls return the same promise.
 * It never rejects: a failed request only means the modal opens the way it
 * would have without the preload.
 */
export function preloadAndroidBetaInvite(firstImage: SlideImage | undefined): Promise<void> {
  preloading ??= Promise.all([
    import('./AndroidBetaInviteModal'),
    firstImage ? decodeSlideImage(firstImage) : undefined,
  ]).then(
    () => undefined,
    () => undefined
  );
  return preloading;
}

function decodeSlideImage({ src, width, height }: SlideImage): Promise<void> {
  const { props } = getImageProps({ src, alt: '', width, height, sizes: SLIDE_IMAGE_SIZES });
  const image = new window.Image();
  // `sizes` and `srcset` before `src`: the browser picks its candidate from
  // them as soon as `src` is set, as it does for the modal's own `<img>`.
  if (props.sizes) image.sizes = props.sizes;
  if (props.srcSet) image.srcset = props.srcSet;
  image.src = props.src;
  return image.decode();
}
