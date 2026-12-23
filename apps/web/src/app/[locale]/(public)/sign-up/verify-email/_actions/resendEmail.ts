'use server';

import type { ActionResult } from '@/lib/action-types';
import { guardByIpRateLimit } from '@/lib/security/rate-limit-ip';
import { createClient } from '@/lib/supabase/server';

export type ResendEmailResult = ActionResult;

export async function resendEmail(email: string): Promise<ResendEmailResult> {
  const ipRateLimited = await guardByIpRateLimit('resendEmail');
  if (ipRateLimited) {
    return ipRateLimited;
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
  });

  if (error) {
    return { error: 'resendFailed' };
  }

  return { success: true };
}
