/** Device checks that run on the main thread (no engine code here: keeps the page bundle small). */

/** Page cap on devices with little memory (≤ 4 GB or a phone-sized screen). */
export const PDF_MAX_PAGES_LOW_MEMORY = 100;

/** Phones and other small-memory devices (main thread only: it looks at the screen too). */
export function isLowMemoryDevice(
  nav: { deviceMemory?: number } = (globalThis.navigator ?? {}) as { deviceMemory?: number },
  smallScreen: boolean = typeof matchMedia === 'function' &&
    matchMedia('(max-width: 640px)').matches,
): boolean {
  return (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) || smallScreen;
}
