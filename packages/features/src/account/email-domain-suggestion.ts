import {
  BR_PROVIDERS,
  createEmailDomainSuggester,
  ES_PROVIDERS,
  GLOBAL_PROVIDERS,
  JP_PROVIDERS,
} from "email-domain-suggestion";

/**
 * The address with its domain corrected, when the domain looks like a single
 * slip on a large mail provider's (`gnail.com`, `gmail.con`, `gmial.com`,
 * `yahoo.co.pj`); otherwise `null`. A mistake in the part before the @ cannot
 * be caught this way at all, which is why the sign-up code screen also shows
 * the address it sent to.
 *
 * The judgement itself is the `email-domain-suggestion` package's. This
 * module stays, although it is one call, because it is the single place that
 * says which domains this app corrects toward: mobile's sign-up imports it
 * today, and web's sign-up is to import the same function, so the two cannot
 * drift apart by each choosing presets.
 *
 * The package's `JP_CARRIERS` preset (`docomo.ne.jp`, `ezweb.ne.jp`,
 * `softbank.ne.jp`) is deliberately not chosen, so a slip on a carrier
 * domain gets no suggestion.
 *
 * `@__PURE__` lets a bundler drop the call, and with it the package, from
 * an app that imports the `account` barrel without using this function.
 * Without it the top-level call counts as a side effect and the package
 * ships in web's client bundle unused.
 */
export const suggestEmailDomain = /* @__PURE__ */ createEmailDomainSuggester({
  presets: [GLOBAL_PROVIDERS, JP_PROVIDERS, ES_PROVIDERS, BR_PROVIDERS],
});
