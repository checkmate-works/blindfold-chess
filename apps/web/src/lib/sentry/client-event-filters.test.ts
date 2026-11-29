import { describe, expect, it } from 'vitest';

import {
  isForeignInjectedScriptEvent,
  isReasonlessTeardownRejection,
} from './client-event-filters';

function rejectionEvent(mechanismType: string) {
  return { exception: { values: [{ mechanism: { type: mechanismType } }] } };
}

describe('isReasonlessTeardownRejection', () => {
  it('matches a reason-less rejection under the current SDK mechanism name', () => {
    expect(
      isReasonlessTeardownRejection(
        rejectionEvent('auto.browser.global_handlers.onunhandledrejection'),
        undefined
      )
    ).toBe(true);
  });

  it('matches a reason-less rejection under the older mechanism name', () => {
    expect(isReasonlessTeardownRejection(rejectionEvent('onunhandledrejection'), undefined)).toBe(
      true
    );
  });

  it('keeps a rejection that carries a reason', () => {
    expect(
      isReasonlessTeardownRejection(
        rejectionEvent('auto.browser.global_handlers.onunhandledrejection'),
        new Error('boom')
      )
    ).toBe(false);
  });

  it('keeps a rejection with null as its reason', () => {
    expect(
      isReasonlessTeardownRejection(
        rejectionEvent('auto.browser.global_handlers.onunhandledrejection'),
        null
      )
    ).toBe(false);
  });

  it('keeps an undefined exception that did not come from an unhandled rejection', () => {
    expect(isReasonlessTeardownRejection(rejectionEvent('generic'), undefined)).toBe(false);
  });

  it('keeps an event with no exception', () => {
    expect(isReasonlessTeardownRejection({}, undefined)).toBe(false);
  });
});

function framesEvent(...filenames: Array<string | undefined>) {
  return {
    exception: {
      values: [{ stacktrace: { frames: filenames.map((filename) => ({ filename })) } }],
    },
  };
}

describe('isForeignInjectedScriptEvent', () => {
  it('matches an event whose every frame is in an injected executors script', () => {
    expect(
      isForeignInjectedScriptEvent(
        framesEvent('app:///executors/200.js', 'app:///executors/200.js')
      )
    ).toBe(true);
  });

  it("keeps an event with any frame in the app's bundle", () => {
    expect(
      isForeignInjectedScriptEvent(
        framesEvent('app:///executors/200.js', 'app:///_next/static/immutable/chunks/abc.js')
      )
    ).toBe(false);
  });

  it('keeps an event from the Stockfish script', () => {
    expect(isForeignInjectedScriptEvent(framesEvent('app:///stockfish.js'))).toBe(false);
  });

  it('keeps an event with a frame that has no filename', () => {
    expect(isForeignInjectedScriptEvent(framesEvent('app:///executors/200.js', undefined))).toBe(
      false
    );
  });

  it('keeps an event with no frames', () => {
    expect(isForeignInjectedScriptEvent({ exception: { values: [{}] } })).toBe(false);
    expect(isForeignInjectedScriptEvent({})).toBe(false);
  });
});
