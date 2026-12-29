/**
 * Path at which the Maia 3 "simplified" ONNX model is served. The file
 * is fetched into `apps/web/engines/maia/` by `scripts/download-maia.ts`
 * (run by the `prebuild` hook) and exposed via the auth-gated route
 * handler at `/api/engines/maia/[file]`. The handler runs `canUseMaia`
 * before reading bytes off disk, so anonymous or unentitled callers
 * receive 403 without triggering any egress.
 */
export const DEFAULT_MAIA_MODEL_URL = '/api/engines/maia/maia3_simplified.onnx';
