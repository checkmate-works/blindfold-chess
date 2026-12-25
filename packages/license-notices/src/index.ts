/**
 * The open-source notices an app ships, read from its production bundle.
 *
 * Each app's generator builds its bundle with source maps, hands the maps to
 * `packageDirsOfSourceMaps`, and writes `collectNotices`' result in the form
 * its licenses screen reads, with `dependencyFingerprint` beside it. The
 * fingerprint is recomputed before the app is distributed, so a dependency
 * change without a regenerated list stops there instead of shipping a stale
 * list: web in its test suite, since a push of `main` deploys it, and mobile
 * before a TestFlight build.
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
