/* eslint-disable @typescript-eslint/no-require-imports */
const { getSentryExpoConfig } = require("@sentry/react-native/metro");
const path = require("path");

// Find the project and workspace directories
const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

// Expo's default config plus Sentry's serializer, which stamps the bundle and
// its source map with the same Debug ID. A release build uploads the map, and
// Sentry matches a stack trace from the device to it by that ID.
const config = getSentryExpoConfig(projectRoot);

// 1. Watch all files within the monorepo
config.watchFolders = [workspaceRoot];

// 2. Let Metro know where to resolve packages and in what order
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

// 3. Force Metro to resolve (sub)dependencies only from the `nodeModulesPaths`
//
// A package's own dependencies are therefore not found beside it in
// node_modules/.pnpm, only in the app's node_modules or the hoisted copy at
// the workspace root, whichever version happens to be hoisted there. That
// is why `semver` is a direct dependency of the app: react-native-reanimated
// (bundled since the saved games' swipe-to-delete) requires
// `semver/functions/satisfies`, which the root's hoisted semver 6 lacks, so
// the bundle failed with "Unable to resolve". Another package hitting the
// same wall gets the same fix: list the version it needs in package.json.
config.resolver.disableHierarchicalLookup = true;

// 4. Add asset extensions for Stockfish WebView
// - "wasm" for the Stockfish WebAssembly binary
// - "bin" for the Stockfish JS engine (renamed from .js to .js.bin to prevent
//   Metro from parsing it as a JS module — it contains require("fs") etc.)
config.resolver.assetExts = [...config.resolver.assetExts, "wasm", "bin"];

// 5. Keep parallel-session worktrees out of Metro. watchFolders (see 1.)
// covers the whole workspace root, which also contains the worktrees Claude
// Code creates under .claude/worktrees/ — full checkouts of other branches.
// Without this block Metro watches those trees and can resolve modules from
// them, mixing another branch's in-progress code into this dev server.
// The pattern is anchored at this workspace root: a dev server started inside
// one of those worktrees has its own files under .claude/worktrees/ too, and
// a bare /\.claude\/worktrees\// would block every one of them.
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
config.resolver.blockList = [
  ...[config.resolver.blockList].flat().filter(Boolean),
  new RegExp(
    `^${escapeRegExp(path.join(workspaceRoot, ".claude", "worktrees"))}/.*`,
  ),
];

module.exports = config;
