import type { MobileTermsAcceptance } from "@blindfold-chess/features/mobile-api";
import { callMobileApi, failureCodeOf } from "../../auth/api-client";

/**
 * The terms version in force (`GET /terms-acceptance`), which the
 * registration form shows beside its agreement switch and sends back with
 * the username, so the server records an explicit acceptance of exactly the
 * version the player saw. An error code when it cannot be read; the form
 * then registers without one, and the server records the acceptance as
 * deemed rather than explicit.
 */
export async function readTermsAcceptance(): Promise<
  MobileTermsAcceptance | { error: string }
> {
  const response = await callMobileApi("/terms-acceptance");
  const error = await failureCodeOf(response);
  if (error || typeof response === "string")
    return { error: error ?? "serverError" };
  const body = await response.json();
  return typeof body.currentVersion === "string" &&
    typeof body.accepted === "boolean"
    ? body
    : { error: "serverError" };
}
