import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

import { getExpHeatmapData } from '@/app/[locale]/(protected)/mypage/(confirmed)/_lib/getExpHeatmapData';

/**
 * The signed-in user's Exp activity — the data behind the web mypage's
 * activity section (`ExpActivityHeatmap`), authenticated by the app's bearer
 * token instead of the cookie: daily totals and their per-module breakdown,
 * keyed by UTC day, plus the instant (`asOf`) the range was taken from.
 *
 * The range is the web's full heatmap span, even where the app draws fewer
 * days: one shape for both clients keeps the bucketing rule in
 * `getExpHeatmapData` alone, and the payload is at most one entry per day.
 */
export async function GET(request: Request) {
  return withMobileErrors('activity', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const data = await getExpHeatmapData(auth.user.id);
    return mobileJson(data);
  });
}

export const OPTIONS = mobilePreflight;
