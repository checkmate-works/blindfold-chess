import { and, eq } from 'drizzle-orm';
import 'server-only';

import { db, reportResolutionClaims } from '@/lib/db';

/** The claim persists across external calls without holding a database connection. */
export async function withReportResolutionClaim<T>(targetKey: string, work: () => Promise<T>) {
  const [claim] = await db
    .insert(reportResolutionClaims)
    .values({ targetKey })
    .onConflictDoNothing()
    .returning({ token: reportResolutionClaims.token });
  if (!claim) return { error: 'reportResolutionBusy' } as const;
  try {
    return await work();
  } finally {
    await db
      .delete(reportResolutionClaims)
      .where(
        and(
          eq(reportResolutionClaims.targetKey, targetKey),
          eq(reportResolutionClaims.token, claim.token)
        )
      );
  }
}
