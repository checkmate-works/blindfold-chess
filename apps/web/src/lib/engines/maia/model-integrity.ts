import { createHash } from 'crypto';

/**
 * SHA-256 of the upstream `maia3_simplified.onnx` this application ships.
 *
 * The model is not in git: every build fetches it over the network, either
 * from maiachess.com or from the URL in `MAIA_MODEL_URL` (a signed link to
 * our Storage mirror). Whoever controls that URL, or the object behind it,
 * would otherwise decide which ONNX graph the browsers of signed-in users
 * load and execute. Pinning the digest here makes the repository, not the
 * download location, the authority on the file's contents.
 *
 * A new model version means a new filename and a new digest together; see
 * `ALLOWED_FILES` in `src/app/api/engines/maia/[file]/route.ts`.
 */
export const MAIA_MODEL_SHA256 = '405bf76c15727dad8728b352c06a8f3c1b80fb2760e8d666b32485c63d75b856';

export type MaiaModelCheck = { ok: true } | { ok: false; actualSha256: string };

/** Compares the bytes of a would-be Maia model with the pinned digest. */
export function checkMaiaModel(bytes: Uint8Array): MaiaModelCheck {
  const actualSha256 = createHash('sha256').update(bytes).digest('hex');
  return actualSha256 === MAIA_MODEL_SHA256 ? { ok: true } : { ok: false, actualSha256 };
}
