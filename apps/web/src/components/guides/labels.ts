import type { GuideLang } from '@/content/guides';

/** Interface words of the guide template, per language. */
export const UI: Record<
  GuideLang,
  {
    guides: string;
    home: string;
    steps: string;
    why: string;
    problems: string;
    check: string;
    faq: string;
    related: string;
    tool: string;
    free: string;
    readIn: string;
    otherLangName: string;
    updated: string;
    step: string;
  }
> = {
  en: {
    guides: 'Guides',
    home: 'Home',
    steps: 'Steps',
    why: 'Before you start',
    problems: 'Common problems',
    check: 'Check the result',
    faq: 'Questions',
    related: 'Related guides',
    tool: 'The tool for this',
    free: 'Free, no sign-up',
    readIn: 'Read this guide in Hindi',
    otherLangName: 'हिन्दी',
    updated: 'Updated',
    step: 'Step',
  },
  hi: {
    guides: 'गाइड',
    home: 'होम',
    steps: 'चरण',
    why: 'शुरू करने से पहले',
    problems: 'आम समस्याएँ',
    check: 'नतीजा जाँचें',
    faq: 'सवाल और जवाब',
    related: 'और गाइड',
    tool: 'इसके लिए टूल',
    free: 'मुफ़्त, बिना साइन-अप',
    readIn: 'Read this guide in English',
    otherLangName: 'English',
    updated: 'अपडेट',
    step: 'चरण',
  },
};
