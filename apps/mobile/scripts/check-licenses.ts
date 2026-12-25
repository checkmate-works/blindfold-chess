/**
 * Exits with 1 when the app's dependencies are no longer the ones the
 * licenses screen's list was generated from.
 *
 * `testflight.sh` runs it before a build, not the test suite: the licences
 * ask for their notices in what is distributed, so the list has to be right
 * in a build that leaves this machine, not in every commit. The comparison
 * covers the whole dependency graph, wider than what the bundle holds, so as
 * a test it also asked for a re-run after changes that left the list as it
 * was.
 *
 * It reads the installed `node_modules`, so an install that is behind the
 * lockfile gives the answer for the old dependencies.
 *
 * Run from apps/mobile: `pnpm check-licenses`.
 */
import { resolve } from "path";

import { dependencyFingerprint } from "@blindfold-chess/license-notices";

import { DEPENDENCY_FINGERPRINT } from "../src/features/licenses/generated/packages";
import { EXTRA_PACKAGES } from "../src/features/licenses/sources";

if (
  dependencyFingerprint(resolve("."), EXTRA_PACKAGES) !== DEPENDENCY_FINGERPRINT
) {
  console.error(
    "The app's dependencies changed since the license list was generated: run `pnpm bundle-licenses` in apps/mobile and commit the result.",
  );
  process.exitCode = 1;
}
