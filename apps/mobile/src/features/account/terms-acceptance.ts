import type { MobileTermsAcceptance } from "@blindfold-chess/features/mobile-api";
import { callMobileApi, failureCodeOf } from "../../auth/api-client";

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

export async function acceptTermsVersion(
  termsVersion: string,
): Promise<string | null> {
  return failureCodeOf(
    await callMobileApi("/terms-acceptance", {
      method: "POST",
      body: { termsVersion },
    }),
  );
}
