import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  APP_INSTALL_ATTRIBUTE,
  APP_INSTALL_DISMISSED_KEY,
} from '@/lib/app-install-banner/app-install-banner-script';

import { AppInstallBannerDismissButton } from './AppInstallBannerDismissButton';

/**
 * The banner's visibility is CSS keyed off `<html data-app-install>`, which
 * jsdom does not get from the root layout's stylesheet here. So these tests
 * assert what the rule depends on: the attribute is gone and the dismissal is
 * stored, which keeps the bootstrap script from flagging it on later loads.
 */
afterEach(() => {
  document.documentElement.removeAttribute(APP_INSTALL_ATTRIBUTE);
  window.localStorage.clear();
});

describe('AppInstallBannerDismissButton', () => {
  it('stores the closed variant and removes the attribute that displays it', () => {
    document.documentElement.setAttribute(APP_INSTALL_ATTRIBUTE, 'android-beta');
    const { getByRole } = render(
      <AppInstallBannerDismissButton variant="android-beta" label="Close" />
    );

    fireEvent.click(getByRole('button', { name: 'Close' }));

    expect(window.localStorage.getItem(APP_INSTALL_DISMISSED_KEY)).toBe('android-beta');
    expect(document.documentElement.hasAttribute(APP_INSTALL_ATTRIBUTE)).toBe(false);
  });
});
