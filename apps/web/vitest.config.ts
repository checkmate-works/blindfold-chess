import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vitest/config';

// Tests must not see the environment of the shell that launched them. A shell
// prepared for `next dev` exports `NODE_ENV=development` and the local
// `NEXT_PUBLIC_*` values (site URL `http://chess.localhost:3100`, the local Supabase
// URL), and modules such as `src/config.ts` read those at import time — so the
// suite asserted production URLs against localhost and failed in 11 files
// while passing in a clean shell or CI. Vitest only defaults `NODE_ENV` to
// `test` when it is unset, so it has to be forced here.
//
// This runs while the config is loaded, before any worker is spawned, so every
// worker inherits the cleaned environment. A test that needs one of these
// variables sets it itself (`vi.stubEnv`), which keeps the dependency visible
// in the test.
for (const key of Object.keys(process.env)) {
  if (key.startsWith('NEXT_PUBLIC_')) delete process.env[key];
}
// Assigned through a cast: Next's type augmentation declares NODE_ENV readonly.
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

/** Tests that talk to a real PostgreSQL; see `EXCLUDED_FILES` below. */
export const DB_TEST_FILES = 'src/**/*.db.test.ts';

/**
 * `*.db.test.ts` needs the local Supabase Postgres and writes to it, so
 * it is not part of `test`: that task is cached by Turborepo on file
 * contents alone, which cannot see the state of a database, and it runs
 * in several worktrees at once against the one local stack. Those files
 * run through `test:db` (`vitest.db.config.ts`), uncached and one file
 * at a time.
 */
const EXCLUDED_FILES = ['tests/e2e/**', 'node_modules/**', 'dist/**', DB_TEST_FILES];

/**
 * Files that cannot run inside a `vm` context and keep a process of their own.
 *
 * Under `vmForks` the global object IS jsdom's window, on which the DOM
 * standard makes `window` and `location` unforgeable: redefining either throws
 * "Cannot redefine property". Under `forks` Vitest copies jsdom's properties
 * onto Node's global object, where both can be replaced. A test that swaps
 * one of them out belongs here.
 */
const FORKS_FILES = [
  // Replace `window.location`.
  'src/app/\\[locale\\]/\\(public\\)/practice/\\(free-play\\)/_hooks/use-position-draft-sync.test.ts',
  'src/app/\\[locale\\]/\\(public\\)/practice/\\(free-play\\)/fen/_components/FenSession.test.tsx',
  'src/app/\\[locale\\]/\\(public\\)/practice/\\(free-play\\)/puzzle/_hooks/use-puzzle-completion.test.ts',
  'src/app/\\[locale\\]/\\(public\\)/sign-in/_components/EmailPasswordForm.test.tsx',
  'src/app/admin/announcements/_components/AnnouncementForm.test.tsx',
  'src/app/admin/articles/_components/ArticleForm.test.tsx',
  // Replaces `window` with undefined to stand for a server render.
  'src/lib/persistent-settings/local-storage-adapter.test.ts',
  // Imports `next/experimental/testing/server`, whose require hook asks Node
  // for a file name that a module loaded inside a `vm` context does not have.
  'src/proxy.test.ts',
];

/** What `test` and `test:db` have in common. */
export const sharedConfig = defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    /**
     * `mockClear()` on every mock before each test — what 170 files opened
     * their `beforeEach` with by hand. Implementations survive, so a
     * `vi.mock` factory or a `mockResolvedValue` set at module scope still
     * applies; only call history is reset. A test that needs the
     * implementation gone too still calls `vi.resetAllMocks()` itself.
     */
    clearMocks: true,
    setupFiles: ['./vitest.setup.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});

/**
 * `vmForks` gives each file a fresh `vm` context inside a reused process.
 * `forks` starts a process per file and loads jsdom again in each, which was
 * half of the suite's time (about 160 s against 30 s on an 8-core Mac).
 *
 * The process outliving a file means that what a test changes outside its
 * context reaches the next file in the same worker. `vitest.setup.ts` puts
 * `process.env` back for that reason.
 */
export default defineConfig({
  ...sharedConfig,
  test: {
    ...sharedConfig.test,
    // A `vmForks` worker keeps the memory of the contexts it has finished with
    // and is replaced once it passes this limit. The default is the machine's
    // memory divided by its cores: a run with few workers grew each to 3 GB,
    // enough of them pushed a 24 GB Mac into swap, and tests that take
    // milliseconds timed out. 1 GB costs no time. It has to be set here:
    // Vitest ignores it inside a project.
    vmMemoryLimit: '1GB',
    projects: [
      {
        extends: true,
        test: {
          name: 'vm',
          pool: 'vmForks',
          include: ['src/**/*.{test,spec}.{ts,tsx}', 'tests/**/*.{test,spec}.{ts,tsx}'],
          exclude: [...EXCLUDED_FILES, ...FORKS_FILES],
        },
      },
      {
        extends: true,
        test: {
          name: 'forks',
          pool: 'forks',
          include: FORKS_FILES,
          exclude: EXCLUDED_FILES,
        },
      },
    ],
  },
});
