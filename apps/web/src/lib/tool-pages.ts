import type { ToolPageContent } from '@/components/ToolPage';

const PRIVATE = (verb: string) =>
  `No. It ${verb} entirely in your browser, so your file never leaves your device and nothing is stored.`;
const FREE = (name: string) => ({
  q: 'Is it free?',
  a: `Yes. ${name} is free with no sign-up and no watermark.`,
});

/** The FAQ of a tool that needs a pass (Premium or Max); its file never needs an account. */
const PAID = (name: string, plan: 'Premium' | 'Max') => ({
  q: 'Is it free?',
  a: `No. ${name} comes with a ${plan} pass, for a day, a month or a year, with no sign-up and no watermark. The file tools and the Quality scan are free.`,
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
      'Press Clean file. Comments, author details, custom properties, the preview picture and macros are removed by default; change that under More options.',
      'Download your clean deck. What was removed is listed under Details.',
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
      'Press Extract. Pictures, slide text and notes are taken out in Markdown; pick other formats under More options.',
      'Download the files (several files come in one ZIP).',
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
  'ppt-to-markdown': {
    title: 'Convert PowerPoint to Markdown',
    description:
      'Turn a PowerPoint into a clean Markdown file: slide headings, nested bullets, numbered lists, bold, italic, links, tables and speaker notes, with pictures saved beside it. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/ppt-to-markdown',
    lead: 'Headings, bullets, tables, notes and pictures, ready for docs, wikis, Git and AI tools.',
    howTitle: 'How to convert a PowerPoint to Markdown',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Press Convert to Markdown. Slide titles become headings and the text follows in reading order; change the details under More options.',
      'Download the .md file. When the deck has pictures you get a ZIP with the .md and an images folder, linked with alt text.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'What is kept in the Markdown?',
        a: 'Slide titles as headings, text in reading order, bullets nested by list level, numbered lists, bold, italic and links, tables as Markdown tables, speaker notes as a quote, and pictures as linked image files with their alt text.',
      },
      {
        q: 'What happens to merged table cells, charts and SmartArt?',
        a: 'Markdown tables cannot merge cells, so a merged cell shows its text once and the cells it covered stay empty. A chart is written as a note with its data in a table. SmartArt is listed as plain text. Anything that cannot be shown is listed under Details.',
      },
      {
        q: 'Are hidden slides and speaker notes included?',
        a: 'Notes are included by default, as a quote under each slide. Hidden slides are left out unless you tick Hidden slides under More options.',
      },
      FREE('PPT to Markdown'),
    ],
  },
  'tables-to-excel': {
    title: 'Convert PowerPoint tables to Excel',
    description:
      'Save every table in a PowerPoint as a sheet in an Excel file: numbers stay numbers, the header row is bold, merged cells are kept. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/tables-to-excel',
    lead: 'One Excel sheet for every table in your deck, with real numbers and merged cells kept.',
    howTitle: 'How to get PowerPoint tables into Excel',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Press Convert tables to Excel. Each table becomes a sheet named like "Slide 3 Table 1".',
      'Download the .xlsx file and open it in Excel, Google Sheets or LibreOffice.',
    ],
    faq: [
      { q: 'Is my PowerPoint file uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Are numbers real numbers in Excel?',
        a: 'Yes, when a cell is clearly a number: digits with thousands separators, decimals, a minus sign or brackets, a currency symbol in front, or a percent sign. They are stored as numbers and shown the way they were written. Codes such as 007 or +91 98765 and text such as Q3 stay as text.',
      },
      {
        q: 'What about merged cells and column widths?',
        a: 'Merged cells stay merged. Column widths follow the longest text, and the first row is bold and stays in view when you scroll.',
      },
      {
        q: 'What if the deck has no tables?',
        a: 'You are told so plainly and no empty file is made. A table that is only a picture cannot be read. You can also add the data behind charts as extra sheets under More options.',
      },
      FREE('Tables to Excel'),
    ],
  },
  'add-logo-watermark': {
    title: 'Add a logo or watermark to PowerPoint slides',
    description:
      'Put your logo or a DRAFT or CONFIDENTIAL watermark on every slide of a PowerPoint, as a native shape you can still move or delete. Free, no sign-up, and your file never leaves your device.',
    path: '/tools/add-logo-watermark',
    lead: 'Your logo or a watermark on every slide, placed clear of your text and pictures.',
    howTitle: 'How to add a logo or watermark to a PowerPoint',
    steps: [
      'Drop your .pptx file above, then choose your logo, or switch to Watermark text and type it.',
      'Press Add logo (or Add watermark). Pick the place, size, opacity and which slides under More options.',
      'Download the branded deck. The mark is an ordinary picture or text box, so you can edit it in PowerPoint.',
    ],
    faq: [
      { q: 'Is my PowerPoint file or logo uploaded anywhere?', a: PRIVATE('runs') },
      {
        q: 'Will it cover my text or pictures?',
        a: 'No. If the place you chose is taken on a slide, the next free corner is used and the move is listed under Details. Your own content is never moved. A watermark in the centre runs across the slide on purpose.',
      },
      {
        q: 'Which picture formats work, and does the logo keep its quality?',
        a: 'PNG, JPG and SVG. PNG and JPG are used exactly as they are; an SVG is turned into a sharp PNG first. The logo is stored once in the file, however many slides it is on.',
      },
      {
        q: 'Can I put it on the slide master instead?',
        a: 'Yes, under More options. By default it goes on each slide, so it shows even where a layout hides master shapes. On the master it is one shape for the whole deck, and slides that hide master shapes are listed.',
      },
      FREE('Add logo or watermark'),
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
      'Keep Balanced (recommended), or pick Smallest file for e-mail or Best quality for print.',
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
      'Scan a PowerPoint for fonts, small text, low contrast, crowded slides, spelling and file problems, with a score and fixes. AI checked, free, no sign-up, and your file never leaves your device.',
    path: '/tools/quality-scan',
    lead: 'A score out of 100 and a list of what to fix, slide by slide, checked by AI.',
    howTitle: 'How to check a PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'The scan runs straight away and gives you a score and the number of issues.',
      'Use the one-click fix links, open Details for every issue, or download the report.',
    ],
    faq: [
      {
        q: 'Is my PowerPoint file uploaded anywhere?',
        a: 'No. The scan runs in your browser and only reads your deck, so your file never leaves your device and is never changed. Only short snippets of slide text, such as flagged words, are sent to our AI to check the findings. We do not store them, but the free AI models we use may keep what they receive.',
      },
      {
        q: 'What does the AI check do?',
        a: 'Our rules find the issues, then our AI checks them the way a careful reviewer would. It knows that OLX or Zomato are company names, not spelling mistakes, and that a small source line is meant to be small. Findings it dismisses are listed separately with its reason, so nothing is hidden.',
      },
      {
        q: 'How is the score worked out?',
        a: 'Every deck starts at 100. Each issue takes off points by severity - high 6, medium 3, low 1 - and each kind of issue counts at most three times. Findings the AI dismisses do not count.',
      },
      {
        q: 'What does it check?',
        a: 'Fonts and text sizes, shapes off the slide and overlapping text, crowded slides, text contrast and colours, spelling, slide titles, alt text and language, file size, oversized pictures, hidden slides, TODO notes and macros.',
      },
      {
        q: 'Is it free?',
        a: 'Yes. Quality scan is free, AI check included, with no sign-up and no watermark.',
      },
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
      'Press Convert to PowerPoint. Slide size and picture quality have good defaults under More options.',
      'Download your .pptx file.',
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
      'Press Make it professional. Fonts, sizes, colours, alignment and pictures are fixed in one go.',
      'Download your deck. Anything that needs a look is listed under Details.',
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
      PAID('Make it professional', 'Premium'),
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
      'Press Fix font sizes. Titles 32 pt, body 20 pt and nothing under 12 pt by default; change them under More options.',
      'Download your deck. What changed is listed under Details.',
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
      'Press Fix colours. Off-theme colours move to the nearest theme colour; a new palette is under More options.',
      'Download your deck. Contrast warnings are listed under Details.',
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
      PAID('Colours & theme', 'Premium'),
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
      'Press Fix alignment. Nearly lined-up edges snap together and gaps even out.',
      'Download your deck. What moved is listed under Details.',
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
      'Press Fix stretched images. Squashed pictures get their real proportions back.',
      'Download your deck. Blurry pictures are listed under Details.',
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
      PAID('Stretched images', 'Premium'),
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
        a: 'Not by default: “Skip title slides” is ticked. Untick it under More options to number them too.',
      },
      SAFE,
      FREE('Slide numbers & footer'),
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
      'The other shape from your deck is chosen for you: Widescreen 16:9 or Standard 4:3.',
      'Press Change and download your deck. Anything that needs a look is listed under Details.',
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
      'Press Fix export problems. Font names, text split into lines and missing titles are repaired.',
      'Download your deck. What changed is listed under Details.',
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
      PAID('Fix Canva/Google exports', 'Premium'),
    ],
  },
} as const satisfies Record<string, ToolPageContent>;

/** Copy for the Check pages (step 7). */
export const CHECK_PAGES = {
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
      'Press Check brand and download the report. Every slide that is off brand is listed under Details.',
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
      PAID('Brand compliance', 'Max'),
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
      'Choose Indian, British or American English and press Check spelling.',
      'Press a suggestion to fix it, then download the corrected deck.',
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
      PAID('Spelling & consistency', 'Premium'),
    ],
  },
} as const satisfies Record<string, ToolPageContent>;

const AI_PRIVATE = {
  q: 'Is my PowerPoint file uploaded?',
  a: 'No. Your file stays on your device and is read in your browser. Only the slide text the tool works on is sent to our AI to write the suggestions. We do not store it, but the free AI models we use first may keep what they receive.',
};
const AI_REVIEW = {
  q: 'Can I check the changes first?',
  a: 'Yes. Every change that passed our checks is applied, and Details shows each one before and after. Untick any you do not want and update the download; each change is checked again, and your original is never changed.',
};
const AI_SAFE = {
  q: 'Can the AI change my numbers?',
  a: 'No. Numbers, dates, amounts, percentages, names and web addresses are checked automatically: a suggestion that changes, drops or adds one is refused and listed with the reason, and that text stays as it was.',
};

/** Copy for the AI writing tools (text, notes and charts proposed by our AI). */
export const AI_PAGES = {
  'tighten-text': {
    ai: true,
    title: 'Shorten PowerPoint text with AI',
    description:
      'Make wordy slide text shorter and clearer with AI: light, medium or strong, with numbers, names and links kept exactly. Every change is listed and can be left out; your file stays on your device.',
    path: '/tools/tighten-text',
    lead: 'Shorter, clearer bullets in one click, with every change listed.',
    howTitle: 'How to tighten slide text',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Press Tighten text. Body text gets about a third shorter; other strengths are under More options.',
      'Download your deck. Every change is listed under Details, where you can leave any out.',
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
      'Rewrite slide text to sound formal, friendly, persuasive or neutral with AI, with the facts kept exactly. Every change is listed and can be left out; your file stays on your device.',
    path: '/tools/tone',
    lead: 'Formal, friendly, persuasive or neutral: same facts, new voice.',
    howTitle: 'How to change the tone of a deck',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Pick a tone: formal, friendly, persuasive or neutral.',
      'Press Change tone and download your deck. Every change is listed under Details, where you can leave any out.',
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
      'Choose the language to translate into.',
      'Press Translate and download your translated deck. Every translation is listed under Details, where you can leave any out.',
    ],
    faq: [
      {
        q: 'Is my PowerPoint file uploaded?',
        a: 'No. Your file stays on your device and is read in your browser. Only the text to translate (slide text, notes and alt text) is sent to our AI. We do not store it, but the free AI models we use first may keep what they receive.',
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
      'Press Write speaker notes. Length, language and slides are under More options.',
      'Download your deck. Every note is listed under Details, where you can leave any out.',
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
      'Turn tables and numbers written on a PowerPoint slide into native, editable charts, no Excel file needed: AI picks the chart type and title, every number comes from your slide. Each chart is listed and can be left out; your file stays on your device.',
    path: '/tools/data-to-chart',
    lead: 'Tables and numbers written on your slides become clean, editable PowerPoint charts.',
    howTitle: 'How to make a chart from a table in PowerPoint',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'Press Make charts. Every table, and every list like "Mobile: 45%", becomes a native chart next to it; with several lists on one slide the best one is charted.',
      'Download your deck. Each chart is shown under Details, where you can leave any out.',
    ],
    faq: [
      {
        q: 'Is my PowerPoint file uploaded?',
        a: 'No. Your file stays on your device. Only the labels and numbers of each table or list are sent to our AI to choose a chart. We do not store them, but the free AI models we use first may keep what they receive.',
      },
      {
        q: 'Can the AI change my numbers?',
        a: 'No. The AI only chooses the chart type and a title. Every number is taken straight from your slide, and the chart is checked against it before you download.',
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
  infographics: {
    ai: true,
    title: 'Turn a PowerPoint slide into an infographic',
    description:
      'Turn a slide of bullet points into a clean, editable infographic: process steps, timeline, comparison, KPI cards, cycle, funnel, pyramid and more, in your theme colours and fonts. Your file stays on your device.',
    path: '/tools/infographics',
    lead: 'A slide of bullet points becomes a clean infographic made of native, editable shapes.',
    howTitle: 'How to turn a slide into an infographic',
    steps: [
      'Drop your .pptx file above, or choose it with the button.',
      'The best slide is picked for you; choose another if you like and press Make infographic.',
      'Download your deck, or press Try another style. You can edit the text under Details.',
    ],
    faq: [
      {
        q: 'Is my PowerPoint file uploaded?',
        a: 'No. Your file stays on your device. Only the text of the slide you pick is sent to our AI to place it into the style. We do not store it, but the free AI models we use first may keep what they receive.',
      },
      {
        q: 'Can I edit the infographic in PowerPoint?',
        a: 'Yes. It is made of native PowerPoint shapes and text boxes in your theme colours and fonts, grouped together, never a picture. Ungroup it to move or restyle any part.',
      },
      {
        q: 'Does the AI rewrite my text?',
        a: 'No. It only places your slide’s text into the style and may write a short heading. Numbers, dates, amounts and web addresses are checked against your slide before anything is built.',
      },
      {
        q: 'What happens to my original slide?',
        a: 'By default the infographic goes on a new slide right after it, and the original is kept as it is. You can choose to replace the slide’s text instead; its title, speaker notes and pictures stay.',
      },
    ],
  },
} as const satisfies Record<string, ToolPageContent>;
