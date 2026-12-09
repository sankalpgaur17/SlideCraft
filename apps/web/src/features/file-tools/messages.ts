import { passDetails } from '../ai-tools/gateway';
import { checkFile, MAX_FILE_BYTES, messageFor } from '../fix-fonts/messages';
import type { Problem } from '../fix-fonts/messages';

export type { Problem };
export { checkFile as checkDeck };

export const PDF_ACCEPT = '.pdf,application/pdf';

/** Checks a picked PDF before reading it; `null` when it may be opened. */
export function checkPdf(file: { name: string; size: number }): Problem | null {
  if (!/\.pdf$/i.test(file.name))
    return {
      title: 'This isn’t a PDF',
      detail: 'Choose a .pdf file. To fix a PowerPoint file, use one of the other tools.',
    };
  if (file.size > MAX_FILE_BYTES)
    return {
      title: 'This file is too large',
      detail: 'PDFs up to 150 MB can be converted in the browser. Try splitting the PDF first.',
    };
  if (file.size === 0)
    return { title: 'This file is empty', detail: 'Choose a PDF with pages in it.' };
  return null;
}

/** Plain-language message for a failure code; `message` is the engine's text for option errors. */
export function problemFor(code: string | null, message = ''): Problem {
  switch (code) {
    case 'INVALID_OPTION':
      return { title: 'Check the options', detail: message || 'One of the options can’t be used.' };
    case 'INVALID_QUERY':
      return {
        title: 'Check what you’re searching for',
        detail: message || 'The search text or pattern can’t be used.',
      };
    case 'INVALID_PATTERN':
      return {
        title: 'Check the pattern',
        detail:
          message ||
          'This regular expression can’t be used. Check it, or turn off “Regular expression”.',
      };
    case 'SEARCH_TIMEOUT':
    case 'PATTERN_TOO_COMPLEX':
      return {
        title: 'This pattern is too complex',
        detail:
          'The search was stopped so your browser doesn’t freeze. Try a simpler pattern, or turn off “Regular expression”.',
      };
    case 'RECHECK_FAILED':
      return {
        title: 'We stopped to keep your deck safe',
        detail:
          'A change didn’t come out as asked, so nothing was changed. Your original file is untouched.',
      };
    case 'LIMIT_REACHED': {
      if (passDetails(message).limit === 'failures')
        return {
          title: 'Too many failed AI runs today',
          detail:
            'To keep things fair, AI runs stop after too many failures in a day. Please try again tomorrow. Nothing was changed.',
        };
      const at = passDetails(message).resetsAt;
      const t = at ? Date.parse(at) : NaN;
      const when = Number.isFinite(t)
        ? new Date(t).toLocaleString('en-GB', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            timeZoneName: 'short',
          })
        : 'tomorrow';
      return {
        title: 'You have used today’s AI runs',
        detail: `Your pass allows a set number of AI runs a day. They start again at ${when}. Nothing was changed.`,
      };
    }
    case 'PASS_REQUIRED':
      return {
        title: 'This needs a pass',
        detail: 'Get Premium or Max, or connect this browser to your pass. Nothing was changed.',
      };
    case 'PLAN_TOO_LOW':
      return {
        title: 'This needs Max',
        detail:
          'Your pass does not include this tool. Max includes every tool. Nothing was changed.',
      };
    case 'PASS_EXPIRED':
      return {
        title: 'Your pass has ended',
        detail: 'Get a new pass to keep using the paid tools. Nothing renews on its own.',
      };
    case 'AI_BUSY':
      return {
        title: 'Our AI is busy',
        detail: 'Too many requests right now. Please try again in a minute. Nothing was changed.',
      };
    case 'AI_NETWORK':
      return {
        title: 'We couldn’t reach our AI',
        detail: 'Check your internet connection and try again. Your file was not changed.',
      };
    case 'AI_TOO_LARGE':
      return {
        title: 'Too much to send at once',
        detail: 'Choose fewer slides and try again. Your file was not changed.',
      };
    case 'AI_REFUSED':
      return {
        title: 'Our AI declined this deck',
        detail: 'The AI service refused to work on this content. Your file was not changed.',
      };
    case 'AI_UNAVAILABLE':
    case 'AI_NOT_SWITCHED_ON':
      return {
        title: 'Our AI is not available right now',
        detail: 'Please try again in a few minutes. Your file was not changed.',
      };
    case 'BRAND_KIT_MISSING':
      return {
        title: 'Choose your brand rules',
        detail: 'Add a reference deck, or fill in at least one rule of the brand kit.',
      };
    case 'PDF_PASSWORD':
      return {
        title: 'This PDF is password-protected',
        detail:
          'Open it, save a copy without the password (or print it to a new PDF), and try again.',
      };
    case 'PDF_DAMAGED':
      return {
        title: 'This PDF looks damaged',
        detail: 'We couldn’t read it. Open it in a PDF viewer, save a fresh copy and try again.',
      };
    case 'PDF_TOO_MANY_PAGES':
      return {
        title: 'This PDF has more than 300 pages',
        detail: 'Split it into parts of up to 300 pages and convert each part.',
      };
    case 'PDF_TOO_MANY_PAGES_LOW_MEMORY':
      return {
        title: 'This PDF has more than 100 pages',
        detail:
          'On this device we convert up to 100 pages at a time so it doesn’t run out of memory. Split the PDF into parts, or use a computer (up to 300 pages).',
      };
    case 'PDF_EMPTY':
      return { title: 'This PDF has no pages', detail: 'Choose a PDF with at least one page.' };
    case 'PDF_RENDER_FAILED':
      return {
        title: 'Your browser couldn’t draw this PDF',
        detail: 'Try a current version of Chrome, Edge, Firefox or Safari.',
      };
    default: {
      const p = messageFor(code);
      return p.title === 'Something went wrong'
        ? {
            title: 'Something went wrong',
            detail: 'We couldn’t process this file. Your original is untouched - please try again.',
          }
        : p;
    }
  }
}

export const formatSize = (n: number): string =>
  n < 1024 * 1024
    ? `${Math.max(1, Math.round(n / 1024))} KB`
    : `${(n / 1024 / 1024).toFixed(1)} MB`;

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;
