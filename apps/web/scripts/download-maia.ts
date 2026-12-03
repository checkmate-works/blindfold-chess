import { existsSync, mkdirSync, readFileSync } from 'fs';
import { writeFile } from 'fs/promises';
import { join } from 'path';

import { MAIA_MODEL_SHA256, checkMaiaModel } from '../src/lib/engines/maia/model-integrity';

/**
 * Downloads the Maia 3 "simplified" ONNX model to `apps/web/public/engines/maia/`.
 *
 * The model itself (~46 MB) is not committed to git — it lives in the
 * gitignored public engine directory and is fetched on demand by this
 * script. The `prebuild` hook in package.json invokes this so production
 * deploys always have it; developers run `pnpm download-maia` once to
 * pull it into their local dev tree.
 *
 * Upstream: CSSLab/maia-platform-frontend hosts the file on their own
 * Vercel deployment at maiachess.com. This is the canonical distribution
 * point — there is no `maia-chess` GitHub release for the simplified
 * Maia 3 model as of this writing. maiachess.com now answers scripted
 * requests with a bot-protection challenge (HTTP 429), so Production and
 * Preview builds set `MAIA_MODEL_URL` to a signed URL for our private
 * Supabase Storage mirror instead; the upstream URL below is only the
 * fallback for local use. Re-creating the mirror is described in
 * docs/maia-model-mirror-runbook.md.
 *
 * The model is GPL-3.0 licensed (a derivative work of the Maia Chess
 * project's training pipeline). Attribution and source-code pointers
 * are listed on the /licenses page; nothing else is required for plain
 * redistribution of the unmodified binary.
 */

const MAIA_MODEL_URL =
  process.env.MAIA_MODEL_URL ?? 'https://www.maiachess.com/maia3/maia3_simplified.onnx';

// NOT under public/: the file must be readable by the auth-gated
// route handler (/api/engines/maia/[file]) but unreachable as a static
// asset. next.config.ts's `outputFileTracingIncludes` bundles this
// directory into the deployed Vercel Function artifact.
const TARGET_DIR = join('engines', 'maia');
const TARGET_FILENAME = 'maia3_simplified.onnx';
const TARGET_PATH = join(TARGET_DIR, TARGET_FILENAME);

async function downloadMaiaModel(): Promise<void> {
  if (existsSync(TARGET_PATH)) {
    const cached = checkMaiaModel(readFileSync(TARGET_PATH));
    if (cached.ok) {
      console.log(`Maia model already present at ${TARGET_PATH}; skipping download.`);
      return;
    }
    console.log(
      `Maia model at ${TARGET_PATH} has SHA-256 ${cached.actualSha256}, expected ${MAIA_MODEL_SHA256} (truncated or a different file); re-downloading.`
    );
  }

  mkdirSync(TARGET_DIR, { recursive: true });

  // MAIA_MODEL_URL is a signed URL in Production and Preview, and a signed
  // URL is a credential: log the host only.
  console.log(`Downloading Maia 3 model from ${new URL(MAIA_MODEL_URL).host} ...`);
  const response = await fetch(MAIA_MODEL_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch Maia model: ${response.status} ${response.statusText}`);
  }

  // The model is ~46 MB — well within Node's heap. Buffering once is
  // simpler than bridging a Web ReadableStream into a Node write stream,
  // and a one-off install script does not benefit from streaming I/O.
  const buffer = Buffer.from(await response.arrayBuffer());

  // Checked before the bytes touch the disk, so a truncated download, a
  // bot-protection page served with HTTP 200 and a replaced file all fail
  // the build instead of being bundled into the deployment.
  const downloaded = checkMaiaModel(buffer);
  if (!downloaded.ok) {
    throw new Error(
      `Downloaded Maia model (${formatMb(buffer.length)}) has SHA-256 ${downloaded.actualSha256}, expected ${MAIA_MODEL_SHA256}; refusing to ship it.`
    );
  }
  await writeFile(TARGET_PATH, buffer);
  console.log(`Downloaded Maia model to ${TARGET_PATH} (${formatMb(buffer.length)}).`);
}

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

downloadMaiaModel().catch((error) => {
  console.error('Failed to download Maia model:', error);
  process.exit(1);
});
