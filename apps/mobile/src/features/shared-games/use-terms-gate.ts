import { useCallback, useEffect, useRef, useState } from "react";

import { useMountedRef } from "../../lib/use-mounted-ref";
import { readTermsAcceptance } from "../account/terms-acceptance";
import { acceptTerms, TERMS_REQUIRED_ERROR } from "./publish-api";

/**
 * The server's refusals of a member who has not accepted the current terms:
 * the routes for shared games and their comments send the first, those for
 * topics, chunks and articles the second.
 */
const TERMS_REFUSALS: ReadonlySet<string> = new Set([
  TERMS_REQUIRED_ERROR,
  "termsAcceptanceRequired",
]);

/**
 * Where the member stands with the terms of service:
 * - `checking` — being read;
 * - `accepted` — nothing to ask (or it could not be read: the server then
 *   decides, and a refusal for the terms turns this into `required`);
 * - `required` — a newer version than the member accepted is in force; the
 *   form asks for it, as registration does, before it sends anything.
 */
type TermsState =
  | { readonly kind: "checking" }
  | { readonly kind: "accepted" }
  | { readonly kind: "required"; readonly version: string };

/**
 * The terms of service a form asks for before it puts text in front of other
 * members, which a member may do only under the version in force.
 *
 * @description
 * The member's standing is read once (`GET /terms-acceptance`), the first
 * time `open` is true: at once for a form that is a screen, on its first
 * opening for one in a sheet that stays mounted. While `status` is
 * `required` the form draws the link to the terms and the switch bound to
 * `agreed`, and holds its button until `satisfied`.
 *
 * Sending goes in two steps. `ensureAccepted` first records the acceptance
 * when one is due (`POST /terms-acceptance`) and resolves to `null`, or to
 * the error code to show. Then the form hands the code of a refused send,
 * whatever it is, to `onRefused`, since the terms may have changed between the read and the
 * send. Either way a stale version is read again, so the form asks for the
 * one now in force.
 */
export function useTermsGate(open: boolean) {
  const [terms, setTerms] = useState<TermsState>({ kind: "checking" });
  const [agreed, setAgreed] = useState(false);
  const mounted = useMountedRef();

  const read = useCallback(async () => {
    const answer = await readTermsAcceptance();
    if (!mounted.current) return;
    setAgreed(false);
    setTerms(
      "error" in answer || answer.accepted
        ? { kind: "accepted" }
        : { kind: "required", version: answer.currentVersion },
    );
  }, [mounted]);
  const started = useRef(false);
  useEffect(() => {
    if (!open || started.current) return;
    started.current = true;
    void read();
  }, [open, read]);

  const ensureAccepted = async (): Promise<string | null> => {
    if (terms.kind !== "required") return null;
    const accepted = await acceptTerms(terms.version);
    if ("error" in accepted) {
      // A version deployed since the form read it: ask for that one.
      if (accepted.error === "termsVersionMismatch") void read();
      return accepted.error;
    }
    if (mounted.current) setTerms({ kind: "accepted" });
    return null;
  };

  const onRefused = (code: string) => {
    if (TERMS_REFUSALS.has(code)) void read();
  };

  return {
    status: terms.kind,
    agreed,
    setAgreed,
    satisfied:
      terms.kind === "accepted" || (terms.kind === "required" && agreed),
    ensureAccepted,
    onRefused,
  };
}
