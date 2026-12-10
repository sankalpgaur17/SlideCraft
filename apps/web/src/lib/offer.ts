/** Session flag: the visitor closed the launch-offer bar (shown again in a new session). */
export const OFFER_BAR_KEY = 'slidedeck.offerBar';

/**
 * Inline script for `<head>`: hides the offer bar before first paint when it was closed in this
 * session (`data-offer="hidden"` on `<html>`), so closing it never makes the page jump later.
 * Plain ES5; it gets its own CSP hash like the theme script.
 */
export const OFFER_BAR_SCRIPT = `(function(){try{if(window.sessionStorage.getItem(${JSON.stringify(OFFER_BAR_KEY)})==='hidden')document.documentElement.setAttribute('data-offer','hidden')}catch(e){}})();`;

/** Hides the bar for the rest of the session. */
export function hideOfferBar(): void {
  document.documentElement.setAttribute('data-offer', 'hidden');
  try {
    sessionStorage.setItem(OFFER_BAR_KEY, 'hidden');
  } catch {
    // hidden on this page only
  }
}
