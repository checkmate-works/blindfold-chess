/**
 * Profile flair (フレア): the one emoji a member shows beside their name.
 *
 * @description
 * A flair is exactly one emoji of the emoji-mart set the profile editor's
 * picker offers (`@emoji-mart/data`, any skin tone), less
 * {@link EXCLUDED_FLAIR_EMOJI_IDS}. The picker hides the excluded ones, and
 * the server refuses any other value when a profile is saved
 * (`isAllowedFlair` in `./flair-allow-list`). The picker alone used to be the
 * only limit: the server checked nothing but a length of 50, so a request
 * sent past the form could store any text as a flair.
 *
 * Because every flair comes from that fixed list, a flair needs no content
 * check of its own before the app shows it to other members; the exclusions
 * are what stand in for one. A flair saved before the list was enforced may
 * be anything, so whatever shows a flair to another member in the app tests
 * it with `isAllowedFlair` again rather than trusting the stored value.
 *
 * Kept free of `server-only` and of the emoji data, so the client picker can
 * import the exclusions without loading the set eagerly.
 */
/**
 * emoji-mart ids a flair may not be, by the categories the avatar image check
 * stops: rude gestures (🖕) and emoji used as sexual innuendo (🍆 🍑 💦 👅).
 *
 * Options not taken: weapons, drugs and alcohol (🔪 🔫 💊 🍺) stay allowed,
 * since as a single emoji beside a name they read as ordinary jokes and the
 * avatar check stops only graphic violence; lips, kisses and swimwear
 * (👄 💋 👙) stay allowed as everyday emoji. A flair that is misused all the
 * same is handled by a report and Reset profile, which clears it.
 *
 * Adding an id here refuses it on the next save and hides it from the
 * picker; flairs already stored keep showing on the web, and the app stops
 * showing them at once.
 */
export const EXCLUDED_FLAIR_EMOJI_IDS: readonly string[] = [
  'middle_finger',
  'eggplant',
  'peach',
  'sweat_drops',
  'tongue',
];

/**
 * The part of the `@emoji-mart/data` set a flair is read from. Declared here
 * because the package's entry is a JSON file, which TypeScript types from the
 * JSON itself rather than from the interfaces the package also ships.
 */
export type FlairEmojiData = {
  emojis: Record<string, { id: string; skins: readonly { native: string }[] }>;
};

/**
 * Every value a flair may take in `data`: the native form of each skin of
 * each emoji not in {@link EXCLUDED_FLAIR_EMOJI_IDS}.
 */
export function allowedFlairsOf(data: FlairEmojiData): ReadonlySet<string> {
  const excluded = new Set(EXCLUDED_FLAIR_EMOJI_IDS);
  const allowed = new Set<string>();
  for (const emoji of Object.values(data.emojis)) {
    if (excluded.has(emoji.id)) continue;
    for (const skin of emoji.skins) allowed.add(skin.native);
  }
  return allowed;
}
