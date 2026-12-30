/* oxlint-disable typescript/no-require-imports */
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

// Module lookup stays at Expo's default: a package finds its own dependencies
// beside it in node_modules/.pnpm first, then in the app's node_modules and the
// workspace root's. Do not set `disableHierarchicalLookup`: with it a package
// gets whichever version is hoisted to the root, and the app shipped
// @react-native/virtualized-lists 0.81 under React Native 0.88, and
// @sentry/core of another version than @sentry/react-native asks for, with no
// error from the bundler.

// 2. Add asset extensions for Stockfish WebView
// - "wasm" for the Stockfish WebAssembly binary
// - "bin" for the Stockfish JS engine (renamed from .js to .js.bin to prevent
//   Metro from parsing it as a JS module — it contains require("fs") etc.)
config.resolver.assetExts = [...config.resolver.assetExts, "wasm", "bin"];

// 3. Keep parallel-session worktrees out of Metro. watchFolders (see 1.)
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
