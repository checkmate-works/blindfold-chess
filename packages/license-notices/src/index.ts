/**
 * The open-source notices an app ships, read from its production bundle.
 *
 * Each app's generator builds its bundle with source maps, hands the maps to
 * `packageDirsOfSourceMaps`, and writes `collectNotices`' result in the form
 * its licenses screen reads, with `dependencyFingerprint` beside it. The
 * app's test then recomputes the fingerprint, so a dependency change without
 * a regenerated list fails `pnpm test` instead of shipping a stale list.
 *
 * Node-only: this runs in build scripts and tests, never in an app bundle.
 */
export {
  findSourceMaps,
  packageDirOfSource,
  packageDirsOfSourceMaps,
  packageNameOfPnpmId,
  type BundledPackageDir,
} from "./source-maps";
export {
  collectNotices,
  describePackage,
  poolLicenseTexts,
  urlOf,
  WORKSPACE_SCOPE,
  type CollectedPackage,
  type LicenseOverrides,
  type NoticedPackage,
  type Notices,
} from "./notices";
export {
  dependencyClosure,
  dependencyFingerprint,
  findPackageDir,
} from "./fingerprint";
