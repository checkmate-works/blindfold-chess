import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * When the account offer (`app/(account)/welcome.tsx`, "Nicely done!")
 * opens: as a signed-out player leaves a run that an account would have
 * counted — a finished AI game, or a challenge whose score went unrecorded —
 * and only then.
 *
 * @description
 * The offer used to wait on a flag and open whenever a tab was next
 * focused. Arriving at a tab says nothing about what the player has just
 * done, so it opened with no context, and "Nicely done!" over a list the
 * player had only switched to was an interruption to dismiss rather than a
 * reason to register. Here the offer belongs to the run instead: the screen
 * that shows the run's end arms it while it is mounted
 * ({@link armSignUpOffer}), and the session modal's own ways out
 * (`useCloseSession`) take it ({@link takeSignUpOffer}) and open it over
 * wherever the player lands. Leaving any other way — Android's back
 * button, a link into an article or My Records — opens nothing: those go
 * somewhere the player chose, and the offer would stand in front of it.
 *
 * Nothing announced at the end of a run can collide with it. Rank and
 * requirement sheets come from a recorded run, so only a signed-in player
 * sees them; screen notices ("Game saved", "Session quit") are posted for a
 * run left unfinished, which arms nothing.
 */

/** A device's past offers, kept so it is not made too often. */
export type SignUpOfferHistory = {
  /** How many times it has opened. */
  readonly shown: number;
  /** When it last opened (`Date.now()`), or null if never. */
  readonly lastShownAt: number | null;
};

/**
 * How many times the offer opens on one device, at most.
 *
 * More than once, because "Later" at the end of the very first game is
 * often only "not yet": the player has not seen enough of the app to know
 * whether they want to keep it. Not every time, because a player who keeps
 * playing signed out after being asked has answered, and the result screen
 * already carries a sign-in row for a challenge. Three keeps the offer at
 * moments the player has come back to the app across weeks.
 */
export const SIGN_UP_OFFER_MAX_SHOWN = 3;

/**
 * How long after one offer the next can open: a week, so a second ask
 * lands on another day of play rather than at the end of the next run.
 */
export const SIGN_UP_OFFER_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

const KEY = "SIGN_UP_OFFER_HISTORY";

const NEVER_SHOWN: SignUpOfferHistory = { shown: 0, lastShownAt: null };

/** Whether `history` allows another offer at `now`. */
export function isSignUpOfferDue(
  history: SignUpOfferHistory,
  now: number,
): boolean {
  if (history.shown >= SIGN_UP_OFFER_MAX_SHOWN) return false;
  if (history.lastShownAt === null) return true;
  return now - history.lastShownAt >= SIGN_UP_OFFER_INTERVAL_MS;
}

/**
 * The stored history. A read that fails, or a value that does not parse,
 * counts as no offer allowed: the offer is a nicety, and one that kept
 * opening because its history could not be read would be a nuisance.
 */
export async function loadSignUpOfferHistory(): Promise<SignUpOfferHistory | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw === null) return NEVER_SHOWN;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "shown" in parsed &&
      typeof parsed.shown === "number" &&
      "lastShownAt" in parsed &&
      (parsed.lastShownAt === null || typeof parsed.lastShownAt === "number")
    ) {
      return { shown: parsed.shown, lastShownAt: parsed.lastShownAt };
    }
    return null;
  } catch (e) {
    console.error("Failed to read the sign-up offer history", e);
    return null;
  }
}

/** Counts one more offer, made at `now`. Storage errors are logged. */
export async function recordSignUpOfferShown(
  history: SignUpOfferHistory,
  now: number,
): Promise<void> {
  const next: SignUpOfferHistory = {
    shown: history.shown + 1,
    lastShownAt: now,
  };
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  } catch (e) {
    console.error("Failed to save the sign-up offer history", e);
  }
}

/** What the run that armed the offer was, for the offer's wording. */
export type SignUpOfferSource = "game" | "challenge";

type Armed = {
  readonly token: symbol;
  readonly source: SignUpOfferSource;
  readonly history: SignUpOfferHistory;
};

let armed: Armed | null = null;

/**
 * Arms the offer for the run that just ended, given the history read for
 * it. Returns the disarm for the screen's unmount: it clears this arming
 * only, so a screen that went away after another armed leaves that one be.
 * Does nothing (and returns a no-op) when the history allows no offer now.
 */
export function armSignUpOffer(
  source: SignUpOfferSource,
  history: SignUpOfferHistory,
  now = Date.now(),
): () => void {
  if (!isSignUpOfferDue(history, now)) return () => {};
  const token = Symbol("sign-up-offer");
  armed = { token, source, history };
  return () => {
    if (armed?.token === token) armed = null;
  };
}

/**
 * Takes the armed offer, if any, and counts it as shown: the caller opens
 * it. Taken once, so a second way out of the same run opens nothing.
 */
export function takeSignUpOffer(now = Date.now()): SignUpOfferSource | null {
  const taken = armed;
  if (!taken) return null;
  armed = null;
  void recordSignUpOfferShown(taken.history, now);
  return taken.source;
}
