/**
 * Load the current page again. Its own module because jsdom's
 * `location.reload` can be neither called nor replaced, so the tests of what
 * triggers a reload replace this instead.
 */
export function reloadPage(): void {
  window.location.reload();
}
