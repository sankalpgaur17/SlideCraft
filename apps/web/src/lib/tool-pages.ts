import type { ToolPageContent } from '@/components/ToolPage';

const PRIVATE = (verb: string) =>
  `No. It ${verb} entirely in your browser, so your file never leaves your device and nothing is stored.`;
const FREE = (name: string) => ({
  q: 'Is it free?',
  a: `Yes. ${name} is free with no sign-up and no watermark.`,
});

/** Copy for the file-tool pages (H1, description, how-to, FAQs), keyed by catalogue slug. */
export const TOOL_PAGES = {
  'clean-file': {
    title: 'Clean a PowerPoint file',
    description:
      'Remove speaker notes, comments, author details, hidden slides and macros from a PowerPoint file before you share it. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/clean-file',
    lead: 'Remove comments, author details, macros and hidden leftovers before you share a deck.',
    howTitle: 'How to clean a PowerPoint file',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Tick what to remove — comments, author details, custom properties, the preview picture and macros are ticked for you.',
      'Press Clean file, check what was removed, and download your clean deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'What does “clean” remove?',
        a: 'Only what you tick: speaker notes, comments, author and company details, custom properties, the saved preview picture, hidden slides, hyperlinks and macros. Unused layouts, pictures and leftovers that nothing uses are always removed.',
      },
      {
        q: 'Will my slides look different?',
        a: 'No. Every slide keeps its text, pictures and design; we check each slide against the original before you can download.',
      },
      {
        q: 'What happens to a .pptm file with macros?',
        a: 'With “Macros and ActiveX controls” ticked, the macros are removed and you get a normal .pptx file.',
      },
      FREE('Clean file'),
    ],
  },
  split: {
    title: 'Split a PowerPoint into several files',
    description:
      'Split a PowerPoint deck every few slides, by slide ranges, by sections or into one file per slide. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/split',
    lead: 'Every few slides, by ranges, by sections or one file per slide — design and notes kept.',
    howTitle: 'How to split a PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose how to split: every few slides (10 by default), slide ranges such as 1-5, 6-12, sections, or one file per slide.',
      'Press Split deck and download the files — several files come in one ZIP.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Do the new files keep the design?',
        a: 'Yes. Each file keeps its slides’ layouts, theme, pictures and speaker notes. Layouts and pictures no slide uses are left out, so the files stay small.',
      },
      {
        q: 'Can I split by sections?',
        a: 'Yes, if your deck has sections. Each section becomes its own file, named after the section.',
      },
      {
        q: 'How do I get the files?',
        a: 'One file downloads as a .pptx. Several files download together as one ZIP.',
      },
      FREE('Split'),
    ],
  },
  extract: {
    title: 'Extract text, images and notes from PowerPoint',
    description:
      'Save every picture, the slide text and the speaker notes from a PowerPoint as Markdown, text, CSV or JSON. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/extract',
    lead: 'Pictures at full quality, slide text in reading order, and speaker notes.',
    howTitle: 'How to extract content from PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose what to extract — images, slide text, speaker notes — and the text format.',
      'Press Extract and download the files (several files come in one ZIP).',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Are the images saved at full quality?',
        a: 'Yes. Pictures are saved exactly as they are stored in the deck, named by slide (for example slide-03-image-1.png). A picture used on several slides is saved once.',
      },
      {
        q: 'In which order is the text?',
        a: 'Each slide’s title comes first, then the rest of the text from top to bottom and left to right. Tables are kept as tables in Markdown and as rows in CSV.',
      },
      {
        q: 'Which text formats can I choose?',
        a: 'Markdown, plain text, CSV (for spreadsheets) and JSON (for developers).',
      },
      FREE('Extract'),
    ],
  },
  compress: {
    title: 'Compress a PowerPoint file',
    description:
      'Make a PowerPoint file smaller by resizing pictures to the size they are shown at — no visible loss. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/compress',
    lead: 'Shrink big decks by resizing pictures to the size they are shown at.',
    howTitle: 'How to compress a PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Pick a quality: Balanced (default), Smaller for e-mail, or Best quality for print.',
      'Press Compress, see how much smaller it got, and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Will my pictures look worse?',
        a: 'Not at the size they are shown. Each picture is resized to what its slide needs (150 ppi on Balanced) and pictures with transparency stay PNG.',
      },
      {
        q: 'What else makes the file smaller?',
        a: 'Identical pictures are stored once, and layouts and pictures that nothing uses are removed. Your slides themselves are not changed.',
      },
      {
        q: 'Are videos compressed?',
        a: 'Not yet. Audio and video are kept as they are and listed in the report.',
      },
      FREE('Compress'),
    ],
  },
  merge: {
    title: 'Merge PowerPoint files',
    description:
      'Combine 2 to 20 PowerPoint decks into one, in the order you choose, each keeping its own design. Free, no sign-up, and your files never leave your device.',
    path: '/tools/merge',
    lead: 'Combine decks in the order you choose — each keeps its own design and becomes a section.',
    howTitle: 'How to merge PowerPoint files',
    steps: [
      'Drop 2 to 20 .pptx files above, or choose them with the button.',
      'Put them in order: drag them, or use the up and down arrows.',
      'Press Merge and download merged.pptx.',
    ],
    faq: [
      { q: 'Are my PowerPoint files uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Do the slides keep their design?',
        a: 'Yes. Each deck brings its own layouts, theme, pictures, charts and notes, so every slide looks as it did. Each deck becomes one section named after its file.',
      },
      {
        q: 'How many files can I merge?',
        a: 'From 2 up to 20 files at a time.',
      },
      {
        q: 'What about macros?',
        a: 'Macros are removed and the merged deck is a normal .pptx file. The report says which files had them.',
      },
      FREE('Merge'),
    ],
  },
  'quality-scan': {
    title: 'PowerPoint quality check',
    description:
      'Scan a PowerPoint for fonts, small text, low contrast, crowded slides, missing titles and alt text, and file problems — with a score and fixes. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/quality-scan',
    lead: 'A score out of 100 and a list of what to fix, slide by slide.',
    howTitle: 'How to check a PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Read your score and the issues, grouped by typography, layout, text density, colour, consistency, accessibility and file hygiene.',
      'Use the “Fix with” links to fix issues, or download the report.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Does the scan change my file?',
        a: 'No. The scan only reads your deck. Fixing happens in the other tools, on a copy.',
      },
      {
        q: 'How is the score worked out?',
        a: 'Every deck starts at 100. Each issue takes off points by severity — high 6, medium 3, low 1 — and each kind of issue counts at most three times.',
      },
      {
        q: 'What does it check?',
        a: 'Fonts and text sizes, shapes off the slide and overlapping text, crowded slides, text contrast and colours, slide titles, alt text and language, file size, oversized pictures, hidden slides, TODO notes and macros.',
      },
      FREE('Quality scan'),
    ],
  },
  'pdf-to-ppt': {
    title: 'Convert PDF to PowerPoint',
    description:
      'Turn every page of a PDF into a PowerPoint slide, with the page text in the speaker notes. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/pdf-to-ppt',
    lead: 'One slide per page, sharp page pictures, and the page text in the speaker notes.',
    howTitle: 'How to convert a PDF to PowerPoint',
    steps: [
      'Drop your .pdf file above, or choose it with the button.',
      'Choose the slide size (match the PDF, 16:9 or 4:3) and the picture quality.',
      'Press Convert to PowerPoint and download your .pptx file.',
    ],
    faq: [
      { q: 'Is my PDF uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Is the text editable?',
        a: 'Each page becomes a picture on its slide, so it looks exactly like the PDF. The page text goes in the speaker notes, ready to copy. Editable slides (OCR) are coming later.',
      },
      {
        q: 'How many pages can I convert?',
        a: 'Up to 300 pages per PDF (100 on phones and other devices with little memory). Split longer PDFs first.',
      },
      {
        q: 'Does it work with password-protected PDFs?',
        a: 'Not yet. Save a copy without the password first, then convert that copy.',
      },
      FREE('PDF → PPT'),
    ],
  },
} as const satisfies Record<string, ToolPageContent>;
