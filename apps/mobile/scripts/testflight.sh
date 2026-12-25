#!/usr/bin/env bash
# Build main's HEAD for iOS on EAS (production profile) and, once built,
# submit it to App Store Connect for TestFlight.
#
#   scripts/testflight.sh [--any-branch] [--local]
#
# Queues the build and returns without waiting. The last line prints the build
# ID; follow it with scripts/testflight-status.sh <build ID> [--watch].
#
# --local builds on this Mac instead and waits for the submission, for when
# EAS's monthly iOS builds have run out (the cloud build then stops with "has
# used its iOS builds from the Free plan this month"). It needs Xcode and
# fastlane, takes 7-15 minutes, and spends no EAS build; the submission is
# free either way. Its last line is the ipa's path, kept so that a failed
# submission can be sent again with `eas submit --path`.
# The signing certificate, provisioning profile and App Store Connect API key
# live on EAS's servers, so no Apple sign-in is needed here after the first run.
set -euo pipefail
cd "$(dirname "$0")/.."

EAS=(npx -y eas-cli@latest)
ANY_BRANCH=false
LOCAL=false
for arg in "$@"; do
  case "$arg" in
    --any-branch) ANY_BRANCH=true ;;
    --local) LOCAL=true ;;
    *) echo "testflight: unknown option $arg" >&2; exit 1 ;;
  esac
done

fail() {
  echo "testflight: $*" >&2
  exit 1
}

# EAS uploads a snapshot of the git commit. A build meant for testers comes
# from a pushed commit on main, so the commit EAS shows can be found on GitHub.
BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$BRANCH" != "main" ] && [ "$ANY_BRANCH" = false ]; then
  fail "on ${BRANCH}, not main. Pass --any-branch if that is intended"
fi
git diff --quiet HEAD -- . ../../packages ../../pnpm-lock.yaml ||
  fail "uncommitted changes (the build would not match the commit it records)"
git fetch --quiet origin "$BRANCH" 2>/dev/null || true
if [ "$(git rev-parse HEAD)" != "$(git rev-parse "origin/$BRANCH" 2>/dev/null || true)" ]; then
  fail "HEAD does not match origin/$BRANCH (not pushed, or not pulled)"
fi

# Reading app.json and computing the fingerprint use the local expo package
[ -d node_modules/expo ] || fail "dependencies missing. Run pnpm install --frozen-lockfile at the repo root"

# The app has to carry the notices of what it ships, and nothing earlier
# compares the list with the installed dependencies.
pnpm --silent check-licenses || fail "the open-source license list could not be confirmed as current (see above)"

"${EAS[@]}" whoami >/dev/null 2>&1 || fail "not logged in to EAS (npx eas-cli login)"

# Without all three, the build has no accounts: resolveBackendConfig in
# src/auth/config.ts returns undefined for a release build missing any of them,
# and the build still passes, so check before spending a build on it.
ENV_NAMES=$("${EAS[@]}" env:list --environment production 2>/dev/null)
for name in EXPO_PUBLIC_SUPABASE_URL EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY EXPO_PUBLIC_API_ORIGIN; do
  echo "$ENV_NAMES" | grep -q "^$name=" || fail "$name is not set in the EAS production environment (README: Release builds)"
done
# Without the DSN the build reports no errors; without the token the native
# build's source-map upload fails, and the build with it.
for name in EXPO_PUBLIC_SENTRY_DSN SENTRY_AUTH_TOKEN; do
  echo "$ENV_NAMES" | grep -q "^$name=" || fail "$name is not set in the EAS production environment (README: Error reporting)"
done

if [ "$LOCAL" = true ]; then
  # CocoaPods and fastlane fail on a shell without a UTF-8 locale, which
  # background and non-login shells often are.
  export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
  fastlane --version >/dev/null 2>&1 ||
    fail "fastlane does not start (a local build needs it; README: Shipping to TestFlight)"
  IPA="$(mktemp -d)/blindfold-chess.ipa"
  "${EAS[@]}" build --platform ios --profile production --local \
    --non-interactive --output "$IPA"
  "${EAS[@]}" submit --platform ios --profile production --path "$IPA" \
    --non-interactive --wait
  echo "testflight: submitted $IPA"
  exit 0
fi

LOG=$(mktemp)
trap 'rm -f "$LOG"' EXIT
"${EAS[@]}" build --platform ios --profile production --auto-submit \
  --non-interactive --no-wait 2>&1 | tee "$LOG"

BUILD_ID=$(grep -oE '/builds/[0-9a-f-]{36}' "$LOG" | head -1 | cut -d/ -f3)
[ -n "$BUILD_ID" ] || fail "could not read the build ID from the output (see the log above)"
grep -q 'Scheduled iOS submission' "$LOG" || fail "no submission was scheduled (build ${BUILD_ID})"
echo "testflight: build $BUILD_ID"
