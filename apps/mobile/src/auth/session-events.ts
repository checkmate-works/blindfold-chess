import { callMobileApi } from "./api-client";

/**
 * Tells the server that the member has signed in, or is about to sign out,
 * for the admin's activity log (`POST /session-events`). The app does both
 * with Supabase Auth directly, so the server does not see them otherwise.
 *
 * Needs the session, so a logout is reported before the session is dropped.
 * Never rejects: signing in and out work the same without the record, so a
 * failure is only logged.
 */
export async function reportSessionEvent(
  event: "login" | "logout",
): Promise<void> {
  try {
    const response = await callMobileApi("/session-events", {
      method: "POST",
      body: { event },
    });
    if (typeof response !== "string" && response.ok) return;
    console.warn(
      `Could not report the ${event} to the server`,
      typeof response === "string" ? response : response.status,
    );
  } catch (error) {
    console.warn(`Could not report the ${event} to the server`, error);
  }
}
