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
      'Tick what to remove - comments, author details, custom properties, the preview picture and macros are ticked for you.',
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
    lead: 'Every few slides, by ranges, by sections or one file per slide - design and notes kept.',
    howTitle: 'How to split a PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose how to split: every few slides (10 by default), slide ranges such as 1-5, 6-12, sections, or one file per slide.',
      'Press Split deck and download the files - several files come in one ZIP.',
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
      'Choose what to extract - images, slide text, speaker notes - and the text format.',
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
      'Make a PowerPoint file smaller by resizing pictures to the size they are shown at - no visible loss. Free, no sign-up, and your file never leaves your device.',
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
    lead: 'Combine decks in the order you choose - each keeps its own design and becomes a section.',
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
      'Scan a PowerPoint for fonts, small text, low contrast, crowded slides, missing titles and alt text, and file problems - with a score and fixes. Free, no sign-up, and your file never leaves your device.',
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
        a: 'Every deck starts at 100. Each issue takes off points by severity - high 6, medium 3, low 1 - and each kind of issue counts at most three times.',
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

const SAFE = {
  q: 'Will my deck still be editable?',
  a: 'Yes. You get a normal, fully editable .pptx file, and your original file is never changed. Every change is checked against the original before you can download.',
};

/** Copy for the Fix & polish pages (step 6). */
export const FIX_PAGES = {
  'make-it-professional': {
    title: 'Make a PowerPoint look professional',
    description:
      'One click fixes fonts, text sizes, colours, alignment, stretched pictures, empty placeholders and slide numbers in your PowerPoint. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/make-it-professional',
    lead: 'Fonts, sizes, colours, alignment and pictures fixed in one go - with a report of every change.',
    howTitle: 'How to make a PowerPoint look professional',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Keep every step ticked (recommended) or untick the ones you don’t want, and pick your fonts if you like.',
      'Press Make it professional, check what was fixed, kept and left for you, and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'What does it fix?',
        a: 'In order: fonts, font sizes, colours (moved to your theme), alignment and spacing, stretched pictures, empty placeholders, and slide numbers (only if some slides already have them). Shapes lying outside the slide and overlapping text boxes are listed for you to decide - they are never moved, because a shape parked off the slide is often there on purpose.',
      },
      SAFE,
      {
        q: 'What is “Left for review”?',
        a: 'Things the rules can’t decide safely - for example a colour that may be a deliberate accent, or two text boxes that overlap. They are left unchanged and listed so you can check them. A change that would make text overflow its box, wrap a one-line heading or cover other text is never made: that text keeps its look and is listed here too.',
      },
      FREE('Make it professional'),
    ],
  },
  'font-sizes': {
    title: 'Fix font sizes in PowerPoint',
    description:
      'Give every slide the same text sizes - titles, subtitles, body text and captions - with nothing below 12 pt. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/font-sizes',
    lead: 'One size per role across every slide, and nothing too small to read.',
    howTitle: 'How to make font sizes consistent in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Check the sizes: titles 32 pt, subtitles 24 pt, body 20 pt, captions 12 pt and nothing under 12 pt by default.',
      'Press Fix font sizes, review what changed, and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'How does it know what is a title?',
        a: 'Title and subtitle placeholders decide first; for other text boxes it looks at size, position, length and weight. Text it can’t place is left unchanged and listed for review.',
      },
      {
        q: 'Will text overflow its box?',
        a: 'No. Text only grows as far as its box allows, and a one-line heading stays on one line. Text that cannot grow without overflowing or covering other text keeps its size and is listed under “Left for review”.',
      },
      {
        q: 'What about big numbers and tables?',
        a: 'Large display text, such as a big “42%”, is kept. Tables keep their sizes and only get the smallest size.',
      },
      FREE('Font sizes'),
    ],
  },
  'colours-and-theme': {
    title: 'Fix colours in PowerPoint',
    description:
      'Move off-theme text and shape colours to your deck’s theme colours, or swap the theme for a new palette - contrast checked. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/colours-and-theme',
    lead: 'Near-miss colours moved to the theme, an optional new palette, and contrast kept readable.',
    howTitle: 'How to fix colours in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Keep “Move off-theme colours” ticked, and pick a palette if you want new theme colours (or keep yours).',
      'Press Fix colours, check the contrast warnings, and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Which colours are changed?',
        a: 'Text, fill and outline colours that are close to one of your theme colours (a colour difference ΔE of 12 or less). Greys, pictures and logos are never touched.',
      },
      {
        q: 'Can it make text harder to read?',
        a: 'No. Each change is checked for contrast against what the text sits on; a change that would make it worse and fall below the readable level is skipped and listed.',
      },
      {
        q: 'What does a palette swap do?',
        a: 'It replaces the six accent colours of your theme, so every shape, chart and text that uses them changes together.',
      },
      FREE('Colours & theme'),
    ],
  },
  'alignment-and-spacing': {
    title: 'Align shapes and fix spacing in PowerPoint',
    description:
      'Snap nearly lined-up boxes into line and even out gaps between rows and columns, on every slide. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/alignment-and-spacing',
    lead: 'Edges that almost line up are snapped, and gaps in rows and columns evened out.',
    howTitle: 'How to align shapes in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose how close edges must be to snap (0.05 in by default).',
      'Press Fix alignment, check what moved, and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Which shapes move?',
        a: 'Only shapes whose edges are within the snap distance of each other, and middle boxes in an evenly spaced row or column. Rotated, locked and grouped shapes stay where they are.',
      },
      {
        q: 'Do connectors follow?',
        a: 'Straight connectors attached to a moved box follow it. Bent connectors are listed for review.',
      },
      SAFE,
      FREE('Alignment & spacing'),
    ],
  },
  'stretched-images': {
    title: 'Fix stretched images in PowerPoint',
    description:
      'Restore the original proportions of squashed or stretched pictures in PowerPoint, without cropping, and find blurry ones. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/stretched-images',
    lead: 'Squashed and stretched pictures get their real proportions back - nothing cropped.',
    howTitle: 'How to fix stretched pictures in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Keep “Flag blurry pictures” ticked to also list low-resolution pictures.',
      'Press Fix stretched images and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'How is the picture fixed?',
        a: 'It is fitted inside its current box at its real proportions and centred, so it never grows past where it was. Crops you made are kept.',
      },
      {
        q: 'What if the stretch was on purpose?',
        a: 'Pictures stretched a lot (like a thin band or texture) are left alone and listed for review. Tiled pictures are kept too.',
      },
      {
        q: 'What does “blurry” mean here?',
        a: 'Fewer than 96 pixels per inch at the size the picture is shown. Nothing is changed; the picture is listed so you can replace it.',
      },
      FREE('Stretched images'),
    ],
  },
  'slide-numbers-and-footer': {
    title: 'Add slide numbers and footers in PowerPoint',
    description:
      'Add or remove slide numbers, footer text and the date on every slide, using your layouts - title slides skipped. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/slide-numbers-and-footer',
    lead: 'Slide numbers, footer text and date on every slide, placed where your layouts put them.',
    howTitle: 'How to add slide numbers in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose Add, Remove or Leave as is for slide numbers, footer text and the date.',
      'Press Update slides and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Where do the numbers go?',
        a: 'Where each slide’s layout puts its slide number, footer and date. If a layout has none, the master’s position is used and the report says so.',
      },
      {
        q: 'Are title slides numbered?',
        a: 'Not by default: “Skip title slides” is ticked. Untick it to number them too.',
      },
      SAFE,
      FREE('Slide numbers & footer'),
    ],
  },
  'find-and-replace': {
    title: 'Find and replace in PowerPoint',
    description:
      'Find and replace text across slides, tables, speaker notes, chart titles and alt text, with a preview of every match. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/find-and-replace',
    lead: 'Search every slide, table, note, chart title and alt text - preview, pick, replace.',
    howTitle: 'How to find and replace in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Type what to find and what to replace it with; choose match case, whole words or a regular expression.',
      'Press Find matches, untick any you want to keep, press Replace and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Does it keep my formatting?',
        a: 'Yes. Each replacement takes the formatting of the text it replaces (the first part, if the match spans several styles).',
      },
      {
        q: 'Can it change numbers by mistake?',
        a: 'No. A match inside a number or web address - like “5” in “2025” - is shown but never replaced. Search for the whole number to change it.',
      },
      {
        q: 'Can I use regular expressions?',
        a: 'Yes. Tick “Regular expression” and use $1, $2 … in the replacement. A pattern that takes too long is stopped after 2 seconds so your browser stays responsive.',
      },
      FREE('Find & replace'),
    ],
  },
  '4-3-to-16-9': {
    title: 'Change PowerPoint from 4:3 to 16:9',
    description:
      'Turn an old 4:3 PowerPoint into widescreen 16:9 (or back) without stretched pictures: layouts are refitted and shapes re-centred. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/4-3-to-16-9',
    lead: 'Widescreen without squashed or stretched slides - and back to 4:3 when you need it.',
    howTitle: 'How to change a PowerPoint to 16:9',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Pick Widescreen 16:9 or Standard 4:3 - the other shape from your deck is chosen for you.',
      'Press Change, check what moved, and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Will my pictures get stretched?',
        a: 'No. Pictures, charts, tables and logos keep their proportions and are re-centred. Title and text placeholders and full-width bars stretch to the new shape; when one is filled with a picture, or the slide background is a picture, the picture is trimmed evenly at the edges instead of being stretched.',
      },
      {
        q: 'What happens to my layouts and master slides?',
        a: 'They are refitted too, so new slides you add later already have the new shape and the placeholders sit in the right place.',
      },
      {
        q: 'What if something ends up off the slide?',
        a: 'Going from 16:9 to 4:3 can push wide content past the edges. Those shapes are listed under “Left for review” so you can move them; a background picture that comes from the theme (and so cannot be trimmed) is listed as well.',
      },
      FREE('4:3 → 16:9'),
    ],
  },
  'fix-canva-google-exports': {
    title: 'Fix PowerPoint exports from Canva and Google Slides',
    description:
      'Repair decks exported from Canva or Google Slides: text split into one box per line, font names like “Montserrat Bold” and missing slide titles. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/fix-canva-google-exports',
    lead: 'Editable text, working font names and real slide titles - without changing how the slides look.',
    howTitle: 'How to fix a Canva or Google Slides export',
    steps: [
      'Drop the .pptx you exported from Canva or Google Slides above.',
      'Keep the three repairs ticked, or untick the ones you do not want.',
      'Press Fix export problems, check the list, and download your deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Why is my exported text one box per line?',
        a: 'Canva and some exporters place every line in its own text box. Lines with the same left edge and style are merged back into one box with paragraphs, so you can edit and reflow the text.',
      },
      {
        q: 'What is wrong with “Montserrat Bold”?',
        a: 'Exports often write the style into the font name. PowerPoint then looks for a font called “Montserrat Bold” and falls back to another font if it cannot find it. The name becomes Montserrat with bold switched on.',
      },
      {
        q: 'Will my slides look different?',
        a: 'No. Each repair is kept only when the text looks exactly as before; anything else is listed for you. Pictures split into tiles are listed too - they are never cut or joined.',
      },
      FREE('Fix Canva/Google exports'),
    ],
  },
} as const satisfies Record<string, ToolPageContent>;

/** Copy for the Check pages (step 7). */
export const CHECK_PAGES = {
  accessibility: {
    title: 'PowerPoint accessibility checker',
    description:
      'Check a PowerPoint for alt text, slide titles, reading order, colour contrast, small text, table headers, text language and link text - with safe fixes. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/accessibility',
    lead: 'Find what makes a deck hard to use with a screen reader or hard to read - and fix the safe parts in one go.',
    howTitle: 'How to check a PowerPoint for accessibility',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Keep the three safe fixes ticked (text language, table header rows and faint text), or untick them.',
      'Press Check accessibility, open each group, and use the links to fix the rest; download the fixed deck if anything was fixed.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'What does it check?',
        a: 'Alt text on pictures and charts (pictures marked decorative need none), a title on every slide and no two slides with the same title, a reading order that follows the slide, text contrast of at least 4.5:1 (3:1 for large text), text under 12 pt, header rows on tables, a language on all text, and links that only say “click here”.',
      },
      {
        q: 'What does it change?',
        a: 'Only three safe things, each switchable: text without a language gets one from its script (for example en-GB for English text when the rest of the deck is en-GB, hi-IN for Devanagari), tables whose first row is bold get their header row marked - only when the table looks exactly the same afterwards - and text below the contrast minimum gets the nearest theme or neutral colour that reads well (only the text colour changes; logos are left alone).',
      },
      {
        q: 'How do I fix the rest?',
        a: 'Each finding links to the tool that fixes it - Font sizes for small text, Colours & theme for contrast it could not fix, Fix Canva/Google exports for missing titles, Find & replace for link text. Alt text and reading order are yours to decide.',
      },
      FREE('The accessibility checker'),
    ],
  },
  'brand-compliance': {
    title: 'Check a PowerPoint against your brand',
    description:
      'Check every slide against your brand: fonts, colour palette, logo, slide size and text sizes, from a reference deck or a simple brand kit. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/brand-compliance',
    lead: 'Every font, colour, missing logo and odd size that is off brand - slide by slide, with the tool that fixes it.',
    howTitle: 'How to check brand compliance in PowerPoint',
    steps: [
      'Drop the deck to check above, or choose it with the button.',
      'Choose where the rules come from: a reference deck that is on brand, or a brand kit (fonts, colours, logo, slide size, text sizes).',
      'Press Check brand, open each slide’s list, and use the links to fix what is off brand.',
    ],
    faq: [
      { q: 'Are my files uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Where is my brand kit stored?',
        a: 'Only in this browser, on this device. It is never uploaded; clearing your browser data removes it.',
      },
      {
        q: 'What does a reference deck give?',
        a: 'Its theme fonts and the fonts its text uses, its theme colours and the colours on its slides, the picture shown on most slides (taken as the logo), its slide size and its usual title and body sizes.',
      },
      {
        q: 'Does it change my deck?',
        a: 'No. It only reports. Each finding links to Fix fonts, Colours & theme, Font sizes or 4:3 → 16:9 so you can fix it there.',
      },
      FREE('Brand compliance'),
    ],
  },
  'spelling-and-consistency': {
    title: 'Spell check and consistency check for PowerPoint',
    description:
      'Find typos, mixed spellings (colour and color), inconsistent capitals, number, currency and date formats, bullet punctuation, double spaces and repeated words in PowerPoint. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/spelling-and-consistency',
    lead: 'Typos and the small inconsistencies that make a deck look careless - fixed one click at a time.',
    howTitle: 'How to check spelling and consistency in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose Indian, British or American English, and keep the dictionary on for spelling.',
      'Press Check spelling, press a suggestion to fix an item, and download the corrected deck.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Which dictionaries are used?',
        a: 'The free Hunspell dictionaries for British and American English (from the SCOWL word lists). They are loaded from this site the first time you check spelling. Indian English uses the British dictionary; a Hindi dictionary is planned.',
      },
      {
        q: 'What is checked besides spelling?',
        a: 'Words spelled two ways in one deck (colour and color), a word written with different capitals, numbers grouped two ways (₹1,00,000 and ₹100,000), mixed currency signs, mixed date formats, bullets that end with a full stop on some lines and not others, double spaces and repeated words.',
      },
      {
        q: 'Does it change my text by itself?',
        a: 'No. Nothing changes until you press a suggestion. Each change keeps the formatting and is checked before it is kept; numbers, dates and formats are only listed, never changed.',
      },
      FREE('Spelling & consistency'),
    ],
  },
} as const satisfies Record<string, ToolPageContent>;

const AI_PRIVATE = {
  q: 'Is my PowerPoint file uploaded?',
  a: 'No. Your file stays on your device and is read in your browser. Only the slide text the tool works on is sent to our AI to write the suggestions, and it is not stored.',
};
const AI_REVIEW = {
  q: 'Can I check the changes first?',
  a: 'Yes. Every suggestion is shown before and after, and you untick the ones you do not want. Only the ones you keep are applied, each is checked again, and you download a copy: your original is never changed.',
};
const AI_SAFE = {
  q: 'Can the AI change my numbers?',
  a: 'No. Numbers, dates, amounts, percentages, names and web addresses are checked automatically: a suggestion that changes, drops or adds one is refused and listed with the reason, and that text stays as it was.',
};

/** Copy for the AI writing tools (text, notes, alt text and charts proposed by our AI). */
export const AI_PAGES = {
  'tighten-text': {
    ai: true,
    title: 'Shorten PowerPoint text with AI',
    description:
      'Make wordy slide text shorter and clearer with AI: light, medium or strong, with numbers, names and links kept exactly. Review every change before it is applied; your file stays on your device.',
    path: '/tools/tighten-text',
    lead: 'Shorter, clearer bullets. You see every change before it is made.',
    howTitle: 'How to tighten slide text',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose how much shorter (light, medium or strong) and which slides.',
      'Press Tighten text, untick any suggestion you do not want, then apply and download your deck.',
    ],
    faq: [
      AI_PRIVATE,
      AI_SAFE,
      AI_REVIEW,
      {
        q: 'What text is rewritten?',
        a: 'Body paragraphs of 8 words or more. Titles, footers, tables, code and paragraphs with mixed formatting (such as a bold lead-in) are kept as they are and listed.',
      },
    ],
  },
  tone: {
    ai: true,
    title: 'Change the tone of a PowerPoint with AI',
    description:
      'Rewrite slide text to sound formal, friendly, persuasive or neutral with AI, with the facts kept exactly. Review every change before it is applied; your file stays on your device.',
    path: '/tools/tone',
    lead: 'Formal, friendly, persuasive or neutral: same facts, new voice.',
    howTitle: 'How to change the tone of a deck',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose the tone and which slides.',
      'Press Change tone, keep the rewrites you like, then apply and download your deck.',
    ],
    faq: [
      AI_PRIVATE,
      AI_SAFE,
      AI_REVIEW,
      {
        q: 'Will the text still fit?',
        a: 'Rewrites stay close to the original length; one that grows too much is refused. The formatting of each paragraph is kept.',
      },
    ],
  },
  'better-titles': {
    ai: true,
    title: 'Better PowerPoint slide titles with AI',
    description:
      'Turn vague slide titles into action titles that state the point of each slide, written by AI from that slide only. Review every title before it is applied; your file stays on your device.',
    path: '/tools/better-titles',
    lead: 'Titles that say the point of each slide, from what is on the slide.',
    howTitle: 'How to improve slide titles',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose which slides.',
      'Press Suggest better titles, keep the ones you like, then apply and download your deck.',
    ],
    faq: [
      AI_PRIVATE,
      AI_REVIEW,
      {
        q: 'Can a title get a number that is not on the slide?',
        a: 'No. A new title may only use numbers that appear on that slide; anything else is refused and the old title stays.',
      },
      {
        q: 'Will the new titles fit?',
        a: 'Each title may grow by about a fifth at most, so it stays inside its box. Empty titles are listed for you to write.',
      },
    ],
  },
  translate: {
    ai: true,
    title: 'Translate a PowerPoint with AI',
    description:
      'Translate a PowerPoint into Hindi, Arabic, Chinese, Japanese, French, Spanish, German, Portuguese, Italian or English with AI, layout kept, speaker notes and alt text included. Your file stays on your device.',
    path: '/tools/translate',
    lead: 'Ten languages, with the layout, numbers and names kept.',
    howTitle: 'How to translate a PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose the language, whether to include speaker notes and alt text, and which slides.',
      'Press Translate, check the translations, then apply and download your translated deck.',
    ],
    faq: [
      {
        q: 'Is my PowerPoint file uploaded?',
        a: 'No. Your file stays on your device and is read in your browser. Only the text to translate (slide text, notes and alt text) is sent to our AI, and it is not stored.',
      },
      {
        q: 'Which languages are supported?',
        a: 'English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese and Italian. Arabic text is set right to left.',
      },
      {
        q: 'What happens to the layout?',
        a: 'Boxes keep their size and place. Longer text is shrunk to fit, never below 60%; a box that would need more stays in the original language and is listed.',
      },
      AI_SAFE,
    ],
  },
  'alt-text': {
    ai: true,
    title: 'Add alt text to PowerPoint pictures with AI',
    description:
      'Write alt text for every picture, chart and diagram in a PowerPoint with AI, and mark decorative pictures, so screen readers can describe your slides. Review each description first; your file stays on your device.',
    path: '/tools/alt-text',
    lead: 'Descriptions for pictures, charts and diagrams, for people using screen readers.',
    howTitle: 'How to add alt text in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose the language, whether to replace existing alt text, and which slides.',
      'Press Write alt text, check each description, then apply and download your deck.',
    ],
    faq: [
      {
        q: 'Is my PowerPoint file uploaded?',
        a: 'No. Your file stays on your device. Each picture to describe (shrunk first when large) and its slide text are sent to our AI, and they are not stored. Charts are described from their data and diagrams from their text.',
      },
      {
        q: 'Which pictures get alt text?',
        a: 'Pictures, charts and diagrams without alt text, or all of them if you choose to replace it. Tiny pictures can only be marked decorative; linked pictures and EMF or SVG files are listed for you.',
      },
      AI_REVIEW,
      {
        q: 'What does decorative mean?',
        a: 'A picture that only decorates the slide (a line, a background shape) is marked decorative, so screen readers skip it instead of reading a description.',
      },
    ],
  },
  'speaker-notes': {
    ai: true,
    title: 'Write PowerPoint speaker notes with AI',
    description:
      'Draft speaker notes for every slide with AI, short, medium or detailed, from what is on each slide. Existing notes are kept unless you choose to replace them; your file stays on your device.',
    path: '/tools/speaker-notes',
    lead: 'What to say on each slide, drafted from the slide itself.',
    howTitle: 'How to add speaker notes to a PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose the length, the language, whether to replace existing notes, and which slides.',
      'Press Write speaker notes, keep the notes you like, then apply and download your deck.',
    ],
    faq: [
      AI_PRIVATE,
      AI_REVIEW,
      {
        q: 'Will it change my slides?',
        a: 'No. Only the notes are written; the slides themselves stay exactly the same. Slides that already have notes keep them unless you tick Replace existing notes.',
      },
      {
        q: 'Can the notes contain numbers that are not on the slide?',
        a: 'No. Notes may only use numbers from that slide; notes with other numbers are refused and listed.',
      },
    ],
  },
  'data-to-chart': {
    ai: true,
    title: 'Turn a PowerPoint table into a chart with AI',
    description:
      'Turn tables of numbers in a PowerPoint into native, editable charts: AI picks the chart type and title, every number comes from your table. Preview each chart first; your file stays on your device.',
    path: '/tools/data-to-chart',
    lead: 'Tables of numbers become clean, editable PowerPoint charts.',
    howTitle: 'How to make a chart from a table in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Choose whether the chart replaces the table or goes next to it, and which slides.',
      'Press Suggest charts, look at each preview, keep the ones you like, then add them and download your deck.',
    ],
    faq: [
      {
        q: 'Is my PowerPoint file uploaded?',
        a: 'No. Your file stays on your device. Only each table’s labels and numbers are sent to our AI to choose a chart, and they are not stored.',
      },
      {
        q: 'Can the AI change my numbers?',
        a: 'No. The AI only chooses the chart type and a title. Every number is taken straight from your table, and the chart is checked against it before you download.',
      },
      {
        q: 'Can I edit the chart afterwards?',
        a: 'Yes. It is a native PowerPoint chart with its data in an embedded sheet, in your theme colours and fonts.',
      },
      {
        q: 'Which tables can become charts?',
        a: 'Tables with labels and numbers. Tables with merged or empty cells, text instead of numbers or mixed units are listed and kept as they are.',
      },
    ],
  },
} as const satisfies Record<string, ToolPageContent>;
