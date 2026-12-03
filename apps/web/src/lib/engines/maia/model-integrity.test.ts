import { createHash } from 'crypto';
import { describe, expect, it } from 'vitest';

import { MAIA_MODEL_SHA256, checkMaiaModel } from './model-integrity';

describe('checkMaiaModel', () => {
  it('rejects bytes whose digest is not the pinned one and reports what it saw', () => {
    const bytes = new TextEncoder().encode('not the model');
    const expected = createHash('sha256').update(bytes).digest('hex');

    expect(checkMaiaModel(bytes)).toEqual({ ok: false, actualSha256: expected });
  });

  it('rejects an empty download', () => {
    expect(checkMaiaModel(new Uint8Array()).ok).toBe(false);
  });

  it('pins a full-length lowercase SHA-256 digest', () => {
    expect(MAIA_MODEL_SHA256).toMatch(/^[0-9a-f]{64}$/);
  });
});
