import { sendGAEvent } from '@next/third-parties/google';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONSENT_ATTRIBUTE } from '@/lib/consent/consent-cookie';
import { CONSENT_REGIME_ATTRIBUTE } from '@/lib/consent/consent-regime';

import { trackSignUp } from './track-sign-up';

vi.mock('@next/third-parties/google', () => ({ sendGAEvent: vi.fn() }));

const html = document.documentElement;

describe('trackSignUp', () => {
  beforeEach(() => {
    vi.mocked(sendGAEvent).mockClear();
    window.dataLayer = [];
  });

  afterEach(() => {
    delete window.dataLayer;
    html.removeAttribute(CONSENT_ATTRIBUTE);
    html.removeAttribute(CONSENT_REGIME_ATTRIBUTE);
  });

  it('sends the sign_up event, without member data, once the visitor agreed', () => {
    html.setAttribute(CONSENT_ATTRIBUTE, 'granted');

    trackSignUp();

    expect(vi.mocked(sendGAEvent).mock.calls).toEqual([['event', 'sign_up', {}]]);
  });

  it('sends it for a notice-only visitor who has not answered', () => {
    html.setAttribute(CONSENT_REGIME_ATTRIBUTE, 'opt_out');

    trackSignUp();

    expect(sendGAEvent).toHaveBeenCalledOnce();
  });

  it('sends nothing for a visitor who must be asked and has not answered', () => {
    trackSignUp();

    expect(sendGAEvent).not.toHaveBeenCalled();
  });

  it('sends nothing for a visitor who refused', () => {
    html.setAttribute(CONSENT_REGIME_ATTRIBUTE, 'opt_out');
    html.setAttribute(CONSENT_ATTRIBUTE, 'denied');

    trackSignUp();

    expect(sendGAEvent).not.toHaveBeenCalled();
  });

  it('sends nothing when Google Analytics never loaded', () => {
    html.setAttribute(CONSENT_ATTRIBUTE, 'granted');
    delete window.dataLayer;

    trackSignUp();

    expect(sendGAEvent).not.toHaveBeenCalled();
  });
});
