import type { NoticedPackage } from '@blindfold-chess/license-notices';

/** One package of the client bundle, from `scripts/bundle-licenses.ts`. */
export type BundledPackage = Omit<NoticedPackage, 'textIndex'>;
