import { dependencyFingerprint } from '@blindfold-chess/license-notices';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it } from 'vitest';

import { BUNDLED_PACKAGES, DEPENDENCY_FINGERPRINT } from './generated/bundled-packages';

const APP_DIR = resolve(__dirname, '../../../../../..');
const NOTICES = resolve(APP_DIR, 'public/licenses/third-party-notices.txt');

describe('the generated list of bundled packages', () => {
  it('was generated from the dependencies installed now', () => {
    expect(
      dependencyFingerprint(APP_DIR),
      "The web app's dependencies changed since /licenses was generated: run `pnpm bundle-licenses` in apps/web and commit the result."
    ).toBe(DEPENDENCY_FINGERPRINT);
    // It reads the package.json of every dependency from disk: well under a
    // second on an idle machine, past the default 5 s on one busy with a build.
  }, 60_000);

  it('lists what the client bundle holds, not server-only or build-only packages', () => {
    const names = new Set(BUNDLED_PACKAGES.map((p) => p.name));
    for (const name of ['next', 'react-dom', 'next-intl', '@supabase/supabase-js', 'chess.js']) {
      expect(names).toContain(name);
    }
    for (const name of ['drizzle-orm', 'stripe', 'typescript', '@babel/core']) {
      expect(names).not.toContain(name);
    }
  });

  it('leaves out the workspace packages and opens links over https', () => {
    for (const p of BUNDLED_PACKAGES) {
      expect(p.name.startsWith('@blindfold-chess/')).toBe(false);
      if (p.url !== null) expect(p.url).toMatch(/^https:\/\//);
    }
  });

  it('has a notices file naming every listed package', () => {
    expect(existsSync(NOTICES)).toBe(true);
    const text = readFileSync(NOTICES, 'utf8');
    for (const p of BUNDLED_PACKAGES) {
      const title =
        p.bundledIn === null ? `${p.name}@${p.version}` : `${p.name} (in ${p.bundledIn})`;
      expect(text).toContain(title);
    }
  });
});
