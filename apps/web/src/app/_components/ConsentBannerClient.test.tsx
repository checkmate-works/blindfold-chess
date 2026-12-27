import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONSENT_REOPENED_ATTRIBUTE } from '@/lib/consent/consent-bootstrap-script';
import { CONSENT_VIEW_COUNTED_KEY } from '@/lib/consent/consent-client';
import { CONSENT_ATTRIBUTE, CONSENT_COOKIE_NAME } from '@/lib/consent/consent-cookie';
import { CONSENT_CHANGED_EVENT } from '@/lib/consent/consent-events';
import { CONSENT_REGIME_ATTRIBUTE } from '@/lib/consent/consent-regime';
import { reloadPage } from '@/lib/consent/reload-page';
import { useStorageAvailabilityContext } from '@/lib/storage/StorageAvailabilityProvider';
import type { StorageAvailability } from '@/lib/storage/storage-availability';

import { ConsentBannerClient } from './ConsentBannerClient';

/**
 * The banner's visibility is CSS, not React: it is in the HTML of every page
 * and the `html[data-consent] .consent-banner` rule in each root layout hides
 * it once a decision exists. jsdom applies no such stylesheet, so these tests
 * assert the thing the rule keys off — the attribute — plus the cookie write
 * and the change event, which is what actually has to be right.
 */

vi.mock('@/lib/storage/StorageAvailabilityProvider', () => ({
  useStorageAvailabilityContext: vi.fn(),
}));

vi.mock('@/lib/consent/reload-page', () => ({ reloadPage: vi.fn() }));

const mockedUseContext = vi.mocked(useStorageAvailabilityContext);

const allAvailable: StorageAvailability = {
  localStorage: true,
  indexedDB: true,
  cookies: true,
  all: true,
};

const cookiesBlocked: StorageAvailability = {
  localStorage: true,
  indexedDB: true,
  cookies: false,
  all: false,
};

function renderBanner() {
  return render(
    <ConsentBannerClient
      regionLabel="Cookie consent"
      ask={{ message: 'May we use analytics cookies?', acceptLabel: 'Agree', denyLabel: 'Decline' }}
      notice={{ message: 'We use analytics cookies.', acceptLabel: 'OK', denyLabel: 'Turn off' }}
    />
  );
}

function setNoticeOnlyRegion() {
  document.documentElement.setAttribute(CONSENT_REGIME_ATTRIBUTE, 'opt_out');
}

/** What the browser was asked to send to the counting endpoint. */
function stubBeacon() {
  const sendBeacon = vi.fn((_url: string, _body: string) => true);
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { sendBeacon }));
  return () => sendBeacon.mock.calls.map(([, body]) => body);
}

const reload = vi.mocked(reloadPage);

beforeEach(() => {
  mockedUseContext.mockReset();
  // Each test is a new document: nothing has been counted in it yet.
  delete (window as unknown as Record<string, unknown>)[CONSENT_VIEW_COUNTED_KEY];
  for (const name of [CONSENT_ATTRIBUTE, CONSENT_REGIME_ATTRIBUTE, CONSENT_REOPENED_ATTRIBUTE]) {
    document.documentElement.removeAttribute(name);
  }
  document.cookie = `${CONSENT_COOKIE_NAME}=; path=/; max-age=0`;
  document.cookie = '_ga=; path=/; max-age=0';
});

afterEach(() => {
  document.documentElement.removeAttribute(CONSENT_ATTRIBUTE);
  vi.unstubAllGlobals();
});

describe('ConsentBannerClient', () => {
  it('renders while the storage probe has not answered yet', () => {
    // `null` means "probe still running", which is also the value during SSR.
    // Withholding the banner here would keep it out of the server-rendered
    // HTML and flash it in on every first visit.
    mockedUseContext.mockReturnValue(null);

    const { container } = renderBanner();

    expect(container.querySelector('.consent-banner')).not.toBeNull();
  });

  it('renders when every storage mechanism is available', () => {
    mockedUseContext.mockReturnValue(allAvailable);

    const { getByRole } = renderBanner();

    expect(getByRole('region', { name: 'Cookie consent' })).toBeTruthy();
  });

  it('renders nothing once the probe reports blocked storage', () => {
    // A decision that cannot be persisted is not worth asking for: the banner
    // would come back on the next page load no matter which button was pressed.
    mockedUseContext.mockReturnValue(cookiesBlocked);

    const { container } = renderBanner();

    expect(container).toBeEmptyDOMElement();
  });

  it('records consent on the cookie, the attribute and a change event', () => {
    mockedUseContext.mockReturnValue(allAvailable);
    const onChange = vi.fn();
    window.addEventListener(CONSENT_CHANGED_EVENT, onChange);

    const { getByText } = renderBanner();
    fireEvent.click(getByText('Agree'));

    expect(document.documentElement.getAttribute(CONSENT_ATTRIBUTE)).toBe('granted');
    expect(document.cookie).toContain(`${CONSENT_COOKIE_NAME}=1:granted`);
    expect(onChange).toHaveBeenCalledTimes(1);

    window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
  });

  it.each([
    ['Agree', 'opt_in:granted'],
    ['Decline', 'opt_in:denied'],
  ])('has the server count a press of %s where visitors are asked', (button, event) => {
    mockedUseContext.mockReturnValue(allAvailable);
    const sent = stubBeacon();

    const { getByText } = renderBanner();
    fireEvent.click(getByText(button));

    expect(sent()).toEqual(['opt_in:shown', event]);
  });

  it.each([
    ['OK', 'opt_out:granted'],
    ['Turn off', 'opt_out:denied'],
  ])('has the server count a press of %s where visitors are told', (button, event) => {
    mockedUseContext.mockReturnValue(allAvailable);
    setNoticeOnlyRegion();
    const sent = stubBeacon();

    const { getByText } = renderBanner();
    fireEvent.click(getByText(button));

    expect(sent()).toEqual(['opt_out:shown', event]);
  });

  describe('counting views', () => {
    it('counts one view per document, however often the banner mounts', () => {
      mockedUseContext.mockReturnValue(allAvailable);
      const sent = stubBeacon();

      renderBanner().unmount();
      renderBanner();

      expect(sent()).toEqual(['opt_in:shown']);
    });

    it('counts nothing while the storage probe has not answered', () => {
      // The probe may still remove the banner; a view is a banner that stays.
      mockedUseContext.mockReturnValue(null);
      const sent = stubBeacon();

      renderBanner();

      expect(sent()).toEqual([]);
    });

    it('counts nothing for a visitor who has already answered', () => {
      // The banner is in their HTML too, hidden by CSS, and "Cookie settings"
      // can show it again: neither is a banner put to an undecided visitor.
      mockedUseContext.mockReturnValue(allAvailable);
      document.documentElement.setAttribute(CONSENT_ATTRIBUTE, 'denied');
      document.documentElement.setAttribute(CONSENT_REOPENED_ATTRIBUTE, '');
      const sent = stubBeacon();

      renderBanner();

      expect(sent()).toEqual([]);
    });

    it('waits for a background tab to come to the front', () => {
      mockedUseContext.mockReturnValue(allAvailable);
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      const sent = stubBeacon();

      renderBanner();
      expect(sent()).toEqual([]);

      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(sent()).toEqual(['opt_in:shown']);

      visibility.mockRestore();
    });
  });

  describe('refusing while analytics were running', () => {
    it('reloads and erases the analytics cookies when a notice-only visitor turns them off', () => {
      // gtag.js stays in the page after its <script> is unmounted, so only a
      // new document stops it reporting.
      mockedUseContext.mockReturnValue(allAvailable);
      setNoticeOnlyRegion();
      document.cookie = '_ga=GA1.1.1.1; path=/';
      document.cookie = '_ga_TEST123=GS1.1.1; path=/';

      const { getByText } = renderBanner();
      fireEvent.click(getByText('Turn off'));

      expect(document.cookie).not.toContain('_ga');
      expect(document.cookie).toContain(`${CONSENT_COOKIE_NAME}=1:denied`);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('reloads when an earlier yes is changed to a no', () => {
      mockedUseContext.mockReturnValue(allAvailable);
      document.documentElement.setAttribute(CONSENT_ATTRIBUTE, 'granted');
      document.documentElement.setAttribute(CONSENT_REOPENED_ATTRIBUTE, '');

      const { getByText } = renderBanner();
      fireEvent.click(getByText('Decline'));

      expect(document.documentElement.hasAttribute(CONSENT_REOPENED_ATTRIBUTE)).toBe(false);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('does not reload when a visitor who must be asked says no', () => {
      mockedUseContext.mockReturnValue(allAvailable);

      const { getByText } = renderBanner();
      fireEvent.click(getByText('Decline'));

      expect(reload).not.toHaveBeenCalled();
    });

    it('does not reload when a notice-only visitor acknowledges the notice', () => {
      mockedUseContext.mockReturnValue(allAvailable);
      setNoticeOnlyRegion();

      const { getByText } = renderBanner();
      fireEvent.click(getByText('OK'));

      expect(reload).not.toHaveBeenCalled();
    });
  });

  it('records a refusal the same way, so the banner stops asking', () => {
    mockedUseContext.mockReturnValue(allAvailable);

    const { getByText } = renderBanner();
    fireEvent.click(getByText('Decline'));

    expect(document.documentElement.getAttribute(CONSENT_ATTRIBUTE)).toBe('denied');
    expect(document.cookie).toContain(`${CONSENT_COOKIE_NAME}=1:denied`);
  });
});
