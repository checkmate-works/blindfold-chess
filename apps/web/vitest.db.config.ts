import { defineConfig } from 'vitest/config';

import { DB_TEST_FILES, sharedConfig } from './vitest.config';

/**
 * The `test:db` run: only the `*.db.test.ts` files that `vitest.config.ts`
 * leaves out, with the same environment, aliases and setup.
 *
 * It expects the local Supabase stack (`pnpm supabase start`) and fails when
 * the database is unreachable instead of skipping, so a green run means the
 * tests ran. Files run one at a time: some suites write fixture rows with
 * fixed ids into `public` and `auth`, and two of them inserting the same
 * rows concurrently would fail on each other rather than on the code.
 */
export default defineConfig({
  ...sharedConfig,
  test: {
    ...sharedConfig.test,
    include: [DB_TEST_FILES],
    exclude: ['node_modules/**'],
    fileParallelism: false,
    globalSetup: ['./vitest.db.global-setup.ts'],
  },
});
