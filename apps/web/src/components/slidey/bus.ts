/** Event that opens the Slidey panel, optionally asking a first message. */
export const OPEN_EVENT = 'slidey:open';

export interface OpenDetail {
  message?: string;
}

/** Opens the Slidey panel (the launcher on every page listens), asking `message` if given. */
export function openSlidey(message?: string): void {
  window.dispatchEvent(
    new CustomEvent<OpenDetail>(OPEN_EVENT, { detail: message ? { message } : {} }),
  );
}
