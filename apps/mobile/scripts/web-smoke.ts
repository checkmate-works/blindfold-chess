/**
 * Mobile Web Export Smoke Check (Web 書き出しの表示確認)
 *
 * Builds the web export (`expo export --platform web`) and opens each tab in
 * headless Chromium at a phone-sized viewport, failing when a screen throws
 * or renders nothing. `pnpm --filter mobile web-smoke` runs it; the
 * repository's `check:*` modes run it whenever `mobile` is in scope.
 *
 * @description
 * The web export is how a screen's layout is looked at without a simulator
 * (`apps/mobile/README.md`, "Looking at screens in a browser"), which is
 * cheaper than booting one and the only way at all where no simulator runs.
 * It breaks silently: a native-only module imported on a screen bundles
 * fine and throws only when the page runs. Twice that left a blank page
 * that went unnoticed until someone next needed it — `@expo/ui`'s
 * BottomSheet ("Cannot find native module 'ExpoUI'"), then the tab bar's
 * `VectorIcon`, which renders through `expo-font`'s `renderToImageAsync`.
 * Bundling alone catches neither, so the check runs the page.
 *
 * What counts as broken: an uncaught exception on the page, or a screen
 * whose body has no text once it has loaded. `console.error` is not:
 * react-native-web logs warnings there that do not stop a screen.
 *
 * Requests to any host other than the local server are aborted, so the
 * check never reaches a backend and its result does not depend on the
 * network; the screens draw their signed-out and offline states. Onboarding
 * is marked as done in `localStorage` (where AsyncStorage keeps it on the
 * web), as the tabs would otherwise redirect to it.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";

import { chromium } from "playwright-core";

import { ONBOARDING_KEY } from "../src/hooks/onboarding-key";

/** `apps/mobile`: the script runs as its `web-smoke` package script. */
const appRoot = resolve(".");

/** Each tab's entry screen, and the onboarding the app starts with. */
const ROUTES = ["/", "/dojo", "/play", "/practice", "/mypage", "/onboarding"];

/** An iPhone's logical size: the layouts the export is looked at for. */
const VIEWPORT = { width: 390, height: 844 };

/** How long a screen may take to draw text before it counts as blank. */
const RENDER_TIMEOUT_MS = 15_000;

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
};

function exportWeb(outputDir: string): void {
  // The export resolves the Stockfish assets, which are copied out of
  // node_modules after an install rather than committed.
  if (!existsSync(join(appRoot, "assets/stockfish/stockfish.wasm"))) {
    run("pnpm", ["copy-stockfish"]);
  }
  run("npx", [
    "expo",
    "export",
    "--platform",
    "web",
    "--output-dir",
    outputDir,
  ]);
}

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, {
    cwd: appRoot,
    stdio: "inherit",
    env: { ...process.env, CI: "1" },
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} exited with ${result.status}`,
    );
  }
}

/** Serves the export as a single-page app: unknown paths get `index.html`. */
function serve(root: string): Promise<Server> {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(
      new URL(request.url ?? "/", "http://x").pathname,
    );
    const file = join(root, normalize(path));
    const isFile =
      file.startsWith(root) && (await stat(file).catch(() => null))?.isFile();
    const target = isFile ? file : join(root, "index.html");
    response.setHeader(
      "Content-Type",
      CONTENT_TYPES[extname(target)] ?? "application/octet-stream",
    );
    response.end(await readFile(target));
  });
  return new Promise((done) =>
    server.listen(0, "127.0.0.1", () => done(server)),
  );
}

async function checkRoutes(origin: string): Promise<string[]> {
  const browser = await chromium.launch();
  const failures: string[] = [];
  try {
    for (const route of ROUTES) {
      const context = await browser.newContext({ viewport: VIEWPORT });
      await context.route("**/*", (request) =>
        request.request().url().startsWith(origin)
          ? request.continue()
          : request.abort(),
      );
      await context.addInitScript((key) => {
        localStorage.setItem(key, "true");
      }, ONBOARDING_KEY);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));

      await page.goto(origin + route);
      const drew = await page
        .waitForFunction(() => document.body.innerText.trim().length > 0, {
          timeout: RENDER_TIMEOUT_MS,
        })
        .then(() => true)
        .catch(() => false);
      // Errors thrown by effects after the first frame (the tab icons did).
      await page.waitForTimeout(1_000);

      if (errors.length > 0) {
        failures.push(`${route}: ${[...new Set(errors)].join(" | ")}`);
      } else if (!drew) {
        failures.push(`${route}: nothing drawn within ${RENDER_TIMEOUT_MS} ms`);
      } else {
        console.log(`ok   ${route}`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return failures;
}

async function main(): Promise<void> {
  const outputDir = await mkdtemp(join(tmpdir(), "mobile-web-export-"));
  let server: Server | undefined;
  try {
    exportWeb(outputDir);
    server = await serve(outputDir);
    const { port } = server.address() as AddressInfo;
    const failures = await checkRoutes(`http://127.0.0.1:${port}`);
    if (failures.length > 0) {
      console.error("\nThe web export is broken on these screens:");
      for (const failure of failures) console.error(`FAIL ${failure}`);
      console.error(
        "\nA native-only module is usually the cause: give it a `.web.tsx` " +
          'stand-in or leave it out when Platform.OS is "web" ' +
          "(components/BottomSheet.web.tsx, materialTabIcon in app/(tabs)/_layout.tsx).",
      );
      process.exitCode = 1;
    }
  } finally {
    server?.close();
    await rm(outputDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
