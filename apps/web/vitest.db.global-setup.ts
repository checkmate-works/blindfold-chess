import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LOCAL_SUPABASE_DB_PORT } from './src/lib/local-supabase';

/**
 * Lets one `test:db` run at a time use the local database.
 *
 * Every worktree on the machine talks to the same local Supabase, and some
 * suites insert and delete fixture rows with fixed ids in `public` and
 * `auth`. Two runs overlapping (two sessions checking their branches at the
 * same moment) delete each other's fixtures and fail for a reason that has
 * nothing to do with the code. The lock is a directory in the system temp
 * folder, because creating a directory is atomic and the temp folder is
 * shared by all checkouts, unlike anything inside a worktree.
 *
 * A run that was killed leaves its lock behind; it is taken over once the
 * process id written inside no longer exists.
 */
const lockDir = join(tmpdir(), `blindfold-chess-db-tests-${LOCAL_SUPABASE_DB_PORT}.lock`);
const pidFile = join(lockDir, 'pid');

const WAIT_LIMIT_MS = 5 * 60 * 1000;
const RETRY_EVERY_MS = 1000;

function holderIsAlive(): boolean {
  let pid: number;
  try {
    pid = Number(readFileSync(pidFile, 'utf8'));
  } catch {
    // Created but not yet written, or already being removed: treat as held
    // and look again on the next attempt.
    return true;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM means the process exists but belongs to someone else.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export default async function setup(): Promise<() => void> {
  const deadline = Date.now() + WAIT_LIMIT_MS;
  for (;;) {
    try {
      mkdirSync(lockDir);
      writeFileSync(pidFile, String(process.pid));
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (!holderIsAlive()) {
        rmSync(lockDir, { recursive: true, force: true });
        continue;
      }
      if (Date.now() > deadline) {
        throw new Error(
          `another test:db run has held ${lockDir} for over ${WAIT_LIMIT_MS / 60000} minutes`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_EVERY_MS));
    }
  }
  return () => rmSync(lockDir, { recursive: true, force: true });
}
