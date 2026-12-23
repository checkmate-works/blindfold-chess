import type { MobileTermsAcceptance } from "@blindfold-chess/features/mobile-api";
import { isRecord } from "../../auth/json-guards";
import { requestMobileJson } from "../../auth/read-mobile-json";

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
  const result = await requestMobileJson("/terms-acceptance");
  if ("error" in result) return result;
  const { body } = result;
  return isRecord(body) &&
    typeof body.currentVersion === "string" &&
    typeof body.accepted === "boolean"
    ? { currentVersion: body.currentVersion, accepted: body.accepted }
    : { error: "serverError" };
}
