import '@testing-library/jest-dom';
import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers';
import { type EntryType, performance as nodePerformance } from 'node:perf_hooks';
import { ReadableStream, TransformStream, WritableStream } from 'node:stream/web';
import { afterAll, vi } from 'vitest';

// The import above registers the jest-dom matchers at runtime, but their
// types only reach the global `jest.Matchers` interface, and Vitest 5 stopped
// reading custom matchers from there. jest-dom's own `/vitest` entry does not
// help either: it augments `Assertion<T>`, while Vitest 5's `Assertion` takes
// `<R, T>` (R is `void` for a plain assertion, `Promise<void>` behind
// `.resolves` / `.rejects`). Augmenting `Matchers<R, T>` is what Vitest 5
// documents for custom matchers; it reaches `expect(...)`, asymmetric
// matchers, and `expect.extend` at once. The type parameters must repeat
// Vitest's declaration exactly or the interfaces do not merge. Delete this
// block once jest-dom ships Vitest 5 typings.
declare module 'vitest' {
  /* oxlint-disable typescript/no-empty-object-type --
     an augmentation adds members through `extends`, so the body is empty, and
     T is unused but must be declared for the merge with Vitest's Matchers<R, T> */
  interface Matchers<
    R extends void | Promise<void> = void | Promise<void>,
    T = unknown,
  > extends TestingLibraryMatchers<unknown, R> {}
  /* oxlint-enable typescript/no-empty-object-type */
}

// `next/cache` has no runtime outside a Next server, so every test that
// touches a module using it needs the same three stubs. Declaring them here
// rather than per file is not only less typing: a local `vi.mock('next/cache')`
// REPLACES this factory wholesale, so a test that only wanted `revalidatePath`
// used to lose `unstable_cache` and fail the moment its subject reached a
// cached query — which is exactly what happened when a shared predicate grew a
// new import. `unstable_cache` passes the function straight through because
// the tests care what the query returns, not that it was memoized.
//
// Twenty-six files were declaring one anyway, each keeping whichever one or
// two of the three it happened to need. Do not add another: reach the spies
// with `import { revalidateTag } from 'next/cache'`, which `clearMocks`
// resets between tests like any other.
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

// `server-only` exists to make a build fail when a server module is pulled
// into a client bundle. Under vitest there is no such boundary, so importing
// it would just throw — every test that touched a server module needed this
// no-op, and 71 of them declared it themselves, identically. There is no test
// that would want a different stub: the package has no runtime behaviour.
vi.mock('server-only', () => ({}));

// Vitest reuses a worker process for many files (`vmForks`), and
// `process.env` belongs to the process: a variable one file sets, or restores
// as the string "undefined", would be seen by whichever file runs next and
// fail it depending on the order. Each file therefore hands the environment
// back as it found it. The object itself is restored too, for a test that
// assigns a new one to `process.env`.
const envObject = process.env;
const envAtStart = { ...process.env };
afterAll(() => {
  process.env = envObject;
  for (const key of Object.keys(envObject)) {
    if (!(key in envAtStart)) delete envObject[key];
  }
  Object.assign(envObject, envAtStart);
});

// Inside a `vm` context only what jsdom implements is global, and it has no
// web streams and no performance timeline. Browsers and Node both have them,
// and the code under test (React's streaming renderer, the AWS SDK, the
// history diagnostics) expects them, so Node's are filled in where missing.
for (const [name, value] of Object.entries({ ReadableStream, TransformStream, WritableStream })) {
  if (!(name in globalThis)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
}
// On the prototype, because fake timers build their own `performance` from it
// and would drop a method that exists only on the instance.
if (typeof performance.getEntriesByType !== 'function') {
  Performance.prototype.getEntriesByType = (type) =>
    nodePerformance.getEntriesByType(type as EntryType);
}

// jsdom implements neither `matchMedia` nor `Element.animate`. Components
// that gate on `prefers-reduced-motion` and drive the Web Animations API
// (AiMovePulse, the move-input shake, ...) call both; stub them so those
// code paths run under test instead of throwing. Real browsers have both.
if (!window.matchMedia) {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

if (!Element.prototype.animate) {
  Element.prototype.animate = (() =>
    ({
      cancel: () => {},
      finish: () => {},
      play: () => {},
      pause: () => {},
      reverse: () => {},
      finished: Promise.resolve(),
      onfinish: null,
      oncancel: null,
    }) as unknown as Animation) as typeof Element.prototype.animate;
}
