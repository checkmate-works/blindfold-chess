/**
 * Lint-ban on a bare `hover:underline` in class strings under apps/web/src/app.
 *
 * A link whose only affordance is a hover-time underline is invisible as a
 * link on a touch screen: hover never fires there, so the text is
 * indistinguishable from the copy around it. The shared treatment in
 * `apps/web/src/app/[locale]/_lib/link-classes.ts` underlines at rest and
 * adds a focus ring; its TSDoc also says where an underline is NOT wanted
 * (a label inside a clickable card, a navigation list). Sites that sit in
 * one of those exceptions and still want a pointer-only underline keep it
 * behind an `oxlint-disable-next-line ban/hover-underline` that names the
 * exception — the disable is the record of the decision.
 *
 * The admin tree is exempt: it is driven from a desktop, so hover is real
 * there and the rule would only generate disables.
 *
 * The rule is core `no-restricted-syntax` registered as `ban/hover-underline`
 * (see `ban-plugin.js` for why each ban has its own rule name). Only string
 * and template literals are inspected (`Literal`,
 * `TemplateElement`), so a class assembled from the shared constants never
 * trips it — the constants live in `link-classes.ts`, which is excluded
 * because `CARD_PERMALINK_CLASSES` is the one deliberate hover-only case.
 *
 * @param {string} prefix - the package the ban covers, as the start of its
 *   globs, which Oxlint resolves from the repo root: `'apps/web/'`.
 */
export function hoverUnderlineBan(prefix) {
  const message =
    "A hover-only underline is invisible on touch screens, where the link then reads as plain text. Use TEXT_LINK_CLASSES / TEXT_LINK_MUTED_CLASSES from '@/app/[locale]/_lib/link-classes' (underline at rest + focus ring). If this sits in a navigation list or inside a clickable card — see that module's TSDoc — oxlint-disable this line and say which.";

  return [
    {
      files: [`${prefix}src/app/**/*.{ts,tsx}`],
      excludeFiles: [
        `${prefix}src/app/admin/**`,
        `${prefix}src/app/**/link-classes.ts`,
      ],
      rules: {
        "ban/hover-underline": [
          "error",
          {
            selector: "Literal[value=/hover:underline/]",
            message,
          },
          {
            selector: "TemplateElement[value.raw=/hover:underline/]",
            message,
          },
        ],
      },
    },
  ];
}
