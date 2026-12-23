/** A fair, hedged comparison page. Content is data, rendered by one template. */
export interface Comparison {
  slug: string;
  /** Language of the page (English when absent). */
  lang?: import('../langs').Lang;
  title: string;
  description: string;
  /** Short name of the other option, used as the table heading. */
  otherName: string;
  /** Direct answer, two or three sentences. */
  answer: string;
  intro: readonly string[];
  rows: readonly { aspect: string; other: string; us: string }[];
  chooseOther: readonly string[];
  chooseUs: readonly string[];
  faq: readonly { q: string; a: string }[];
  /** Guide slugs (English) and tool slugs the page links to. */
  guides: readonly string[];
  tools: readonly string[];
}

export const NOTE =
  'Other products change their features and prices. This page describes them in general terms and is not a review; check their own sites for the current details.';

export const EN_COMPARISONS: readonly Comparison[] = [
  {
    slug: 'slidedeck-vs-fixing-by-hand',
    title: 'SlideDeck vs fixing a deck by hand in PowerPoint',
    description:
      'When is it quicker to fix a messy PowerPoint by hand, and when does a tool help? A plain comparison of manual fixing in PowerPoint and SlideDeck, with checked results.',
    otherName: 'By hand in PowerPoint',
    answer:
      'Fixing by hand gives you full control and costs nothing extra, and it is the right choice for a few slides. SlideDeck helps when the same problem repeats across many slides, because it finds and fixes it everywhere in one pass and checks the result against your original.',
    intro: [
      'PowerPoint already has strong tools for consistent decks: slide masters, Replace Fonts, alignment guides and the Slide Size command. If you built the deck from one template, these are usually enough.',
      'Trouble starts with decks that were copied, merged and exported from other tools. Then the problems sit on individual slides, and a master cannot reach them.',
    ],
    rows: [
      {
        aspect: 'Best for',
        other: 'A few slides, or a deck built cleanly from one template.',
        us: 'Long or messy decks where the same problem repeats on many slides.',
      },
      {
        aspect: 'Effort',
        other: 'You find each problem and fix it yourself.',
        us: 'One pass finds and fixes the problem everywhere; you review the report.',
      },
      {
        aspect: 'Control',
        other: 'Complete. You decide every change.',
        us: 'Every change is listed and AI changes can be left out. Unsure items are left unchanged.',
      },
      {
        aspect: 'Checking',
        other: 'You look at the slides.',
        us: 'Each change is checked against the original, and numbers, dates, names and links are kept.',
      },
      {
        aspect: 'Your original file',
        other: 'You choose whether to save over it.',
        us: 'Never changed. You download a new copy.',
      },
      {
        aspect: 'Cost',
        other: 'Included with PowerPoint.',
        us: 'File tools and the Quality scan are free; fix and AI tools need a pass.',
      },
    ],
    chooseOther: [
      'The deck is short or came from one clean template.',
      'You want to make every design decision yourself.',
    ],
    chooseUs: [
      'The deck mixes fonts, sizes and colours from several sources.',
      'You need the same fix on dozens of slides and want a report of what changed.',
    ],
    faq: [
      {
        q: 'Can I use both?',
        a: 'Yes. Many people run the Quality scan to see what is wrong, let a tool fix the repeated problems and then finish the special cases by hand in PowerPoint.',
      },
      {
        q: 'Will the output still open in PowerPoint?',
        a: 'Yes. You get a normal, editable .pptx file.',
      },
    ],
    guides: [
      'make-powerpoint-look-professional',
      'fix-fonts-in-powerpoint',
      'check-powerpoint-quality-before-sharing',
    ],
    tools: ['make-it-professional', 'quality-scan'],
  },
  {
    slug: 'powerpoint-designer-alternatives',
    title: 'PowerPoint Designer alternatives for fixing a deck',
    description:
      'PowerPoint Designer suggests layouts slide by slide. Here is how that differs from tools that fix fonts, sizes, colours and alignment across a whole existing deck.',
    otherName: 'PowerPoint Designer',
    answer:
      'PowerPoint Designer, called Design Ideas in the app, suggests layout options for the slide you are working on. It is a good way to restyle one slide, while SlideDeck is built to repair a whole existing deck and report what it changed.',
    intro: [
      'Designer reacts to what is on a slide and offers new layouts. Whether it is available depends on your version of PowerPoint and your subscription, so check what your copy offers.',
      'A repair tool asks a different question: which parts of this deck are inconsistent, and what is the safest fix for each? The two can be used together.',
    ],
    rows: [
      {
        aspect: 'What it is for',
        other: 'Suggesting new layouts for the slide you are on.',
        us: 'Repairing a whole deck: fonts, sizes, colours, alignment, pictures.',
      },
      {
        aspect: 'Scope',
        other: 'One slide at a time.',
        us: 'Every slide in one pass.',
      },
      {
        aspect: 'Changes the design',
        other: 'Yes, that is the idea; you pick a suggestion.',
        us: 'It keeps your design and your choices and removes inconsistency.',
      },
      {
        aspect: 'Report of changes',
        other: 'No list of what changed across the deck.',
        us: 'Fixed, Kept on purpose and Left for review.',
      },
      {
        aspect: 'Where it runs',
        other: 'Inside PowerPoint.',
        us: 'In your browser; file tools keep the file on your device.',
      },
    ],
    chooseOther: [
      'You want fresh layout ideas for a slide you are building.',
      'You already work in PowerPoint with a subscription that includes it.',
    ],
    chooseUs: [
      'The deck already exists and looks inconsistent.',
      'You want every change checked and listed, and the original left alone.',
    ],
    faq: [
      {
        q: 'Does SlideDeck redesign slides?',
        a: 'No. It keeps your design and fixes what is inconsistent. Infographics is the one tool that builds a new slide from a slide’s content, and it keeps your original.',
      },
      {
        q: 'Can I use Designer after SlideDeck?',
        a: 'Yes. The output is a normal .pptx file.',
      },
    ],
    guides: ['make-powerpoint-look-professional', 'turn-slide-into-infographic'],
    tools: ['make-it-professional', 'infographics'],
  },
  {
    slug: 'canva-vs-slidedeck-fix-existing-deck',
    title: 'Canva vs SlideDeck for fixing an existing deck',
    description:
      'Canva is a design platform; SlideDeck repairs existing PowerPoint files. A fair comparison for people who already have a .pptx and want it clean and still editable.',
    otherName: 'Canva',
    answer:
      'Canva is a design platform for making presentations and other designs, and it can import and export PowerPoint files. SlideDeck does not design from scratch; it repairs the PowerPoint file you already have and gives back a normal, editable .pptx.',
    intro: [
      'If you want to design a new deck, Canva offers templates and a visual editor. If you have a deck that already exists, the question is how it behaves when it moves between tools.',
      'Exports from design tools to PowerPoint can come out with one text box per line, font names that PowerPoint does not know, or missing slide titles. SlideDeck has a tool for exactly those problems.',
    ],
    rows: [
      {
        aspect: 'Best for',
        other: 'Designing new presentations with templates and a visual editor.',
        us: 'Fixing and cleaning a deck that already exists.',
      },
      {
        aspect: 'Starting point',
        other: 'A template or a blank design.',
        us: 'Your .pptx file.',
      },
      {
        aspect: 'Output',
        other: 'Its own design format, with PowerPoint export.',
        us: 'A native, editable PowerPoint file.',
      },
      {
        aspect: 'After a Canva export',
        other: 'The file opens in PowerPoint; how well depends on the design.',
        us: 'Merges split text, repairs font names and gives slides titles, keeping a repair only if the text looks the same.',
      },
      {
        aspect: 'Sign-up',
        other: 'Usually an account.',
        us: 'None. Passes use an email at checkout.',
      },
    ],
    chooseOther: [
      'You are starting a new design and want templates and a visual editor.',
      'You work in a team that already uses it.',
    ],
    chooseUs: [
      'You exported from Canva or Google Slides and the .pptx is awkward to edit.',
      'You need the deck cleaned, compressed, merged or translated and kept as PowerPoint.',
    ],
    faq: [
      {
        q: 'Do I need to stop using Canva?',
        a: 'No. Design in Canva, export a .pptx and use SlideDeck to repair the export if it needs it.',
      },
      {
        q: 'Does the original file change?',
        a: 'No. SlideDeck never changes your original; you download a new file.',
      },
    ],
    guides: ['fix-canva-powerpoint-export', 'fix-fonts-in-powerpoint'],
    tools: ['fix-canva-google-exports', 'fix-fonts'],
  },
  {
    slug: 'online-file-utility-sites-vs-slidedeck',
    title: 'Online PowerPoint utility sites vs SlideDeck',
    description:
      'General online file utilities compress, merge, split and convert many file types. How they differ from SlideDeck, which focuses on PowerPoint and runs file tools in your browser.',
    otherName: 'General file-utility sites',
    answer:
      'General file-utility sites handle many formats, such as PDF, images and Office files, with one set of tools. SlideDeck focuses on PowerPoint, adds fix and AI tools for existing decks, and runs the file tools in your browser so the file stays on your device.',
    intro: [
      'These sites are handy when you need a quick conversion in any format. Many work by uploading your file to their servers; policies on how long files are kept differ, so read each site’s own terms.',
      'A PowerPoint-only tool can go further inside the format, for example refitting layouts when changing slide size, or checking that every slide looks the same after a change.',
    ],
    rows: [
      {
        aspect: 'Formats',
        other: 'Many: PDF, images, Office files and more.',
        us: 'PowerPoint, plus PDF to PowerPoint.',
      },
      {
        aspect: 'Where your file goes',
        other: 'Often uploaded to a server; check the site’s policy.',
        us: 'File tools run in your browser. AI tools send only the slide text they work on.',
      },
      {
        aspect: 'Checking the result',
        other: 'Varies.',
        us: 'Each slide is checked against the original before you can download.',
      },
      {
        aspect: 'Beyond file tools',
        other: 'Usually not focused on deck repair.',
        us: 'Fix tools and AI tools for existing decks.',
      },
      {
        aspect: 'Cost',
        other: 'Often free with limits and paid plans.',
        us: 'File tools and the Quality scan are free; fix and AI tools need a pass.',
      },
    ],
    chooseOther: [
      'You need to convert something that is not a PowerPoint file.',
      'You already have an account you are happy with.',
    ],
    chooseUs: [
      'The file is a PowerPoint and you do not want to upload it.',
      'You want the result checked, and fix or AI tools on the same deck.',
    ],
    faq: [
      {
        q: 'Are the file tools really free?',
        a: 'Yes. Compress, Merge, Split, Clean file, PDF to PPT, Extract, PPT to Markdown, Tables to Excel, Add logo or watermark and the Quality scan are free, with no sign-up and no watermark.',
      },
      {
        q: 'What is sent to your servers?',
        a: 'For file tools, nothing: they run in your browser. AI tools send only the slide text they work on.',
      },
    ],
    guides: ['compress-pptx-file', 'merge-ppt-files', 'split-powerpoint-presentation'],
    tools: ['compress', 'merge', 'split'],
  },
  {
    slug: 'ai-presentation-generators-vs-slidedeck',
    title: 'AI presentation generators vs SlideDeck',
    description:
      'AI presentation generators make a new deck from a prompt. SlideDeck works on the deck you already have. How the two differ and when to use each.',
    otherName: 'AI presentation generators',
    answer:
      'AI presentation generators create a new deck from a prompt or a document. SlideDeck starts from a deck you already have and improves it: it fixes, cleans, rewrites and translates, and keeps the file native and editable.',
    intro: [
      'If you are starting from an idea, a generator can give you a first draft quickly. If you are starting from a file that other people made, you need a way to improve it without rebuilding it.',
      'The two are not rivals. A generated deck can still have mixed fonts or crowded slides, and a repair pass helps there too.',
    ],
    rows: [
      {
        aspect: 'Starting point',
        other: 'A prompt, an outline or a document.',
        us: 'An existing .pptx file.',
      },
      {
        aspect: 'What AI does',
        other: 'Writes and lays out new slides.',
        us: 'Rewrites and translates text and builds charts and infographics from your own content; it never edits the file directly.',
      },
      {
        aspect: 'Control over facts',
        other: 'Depends on the product.',
        us: 'Numbers, dates, names, currency, percentages and links are checked and must stay the same.',
      },
      {
        aspect: 'Your original',
        other: 'Not applicable; there is none.',
        us: 'Never changed.',
      },
      {
        aspect: 'Output',
        other: 'Varies by product.',
        us: 'A normal, editable PowerPoint file.',
      },
    ],
    chooseOther: [
      'You need a first draft of a deck on a topic.',
      'You are happy to work inside the generator’s editor.',
    ],
    chooseUs: [
      'The deck exists and needs to be cleaned, shortened, translated or checked.',
      'You want AI help without letting it change your numbers.',
    ],
    faq: [
      {
        q: 'Does AI edit my file directly?',
        a: 'No. The AI proposes changes; the engine applies and checks them. A change that alters a number, date, name or link is refused.',
      },
      {
        q: 'Can I check what the AI changed?',
        a: 'Yes. Every AI change is listed before and after, and you can leave any out.',
      },
    ],
    guides: [
      'make-powerpoint-text-shorter',
      'translate-powerpoint-to-hindi',
      'turn-numbers-into-charts-powerpoint',
    ],
    tools: ['tighten-text', 'translate', 'data-to-chart'],
  },
  {
    slug: 'ai-chatbots-vs-slidedeck-for-editing-pptx',
    title: 'AI chatbots vs SlideDeck for editing a PowerPoint file',
    description:
      'General AI chatbots can help with slide text, and some can work with files. How that differs from a tool built to edit a .pptx safely, with changes checked and listed.',
    otherName: 'General AI chatbots',
    answer:
      'A general AI chatbot is flexible: you can ask it to rewrite text or suggest ideas for slides. SlideDeck is narrower; it is built to change a .pptx file safely, with every change checked against the original and listed so you can review it.',
    intro: [
      'What a chatbot can do with an uploaded file depends on the product and the plan. Some read the text of a deck; some can produce a new file. Check what yours supports.',
      'Editing a PowerPoint file is different from writing text. Layout, fonts, theme links and formatting inside each paragraph all have to survive, and numbers must not drift.',
    ],
    rows: [
      {
        aspect: 'Flexibility',
        other: 'High: you can ask for almost anything.',
        us: 'Focused: a set of tools for fixing, cleaning and rewriting decks.',
      },
      {
        aspect: 'Keeps formatting',
        other: 'Depends on the product and the request.',
        us: 'Changes keep each paragraph’s formatting, and the result is checked against the original.',
      },
      {
        aspect: 'Numbers and names',
        other: 'You check them yourself.',
        us: 'Checked automatically; a change that alters one is refused.',
      },
      {
        aspect: 'Review',
        other: 'You compare text yourself.',
        us: 'A before and after list for every change, with items you can leave out.',
      },
      {
        aspect: 'Output',
        other: 'Varies.',
        us: 'A native, editable .pptx; the original is never changed.',
      },
    ],
    chooseOther: [
      'You want to brainstorm, outline or ask open questions about your content.',
      'You will paste text back into the deck yourself.',
    ],
    chooseUs: [
      'You want the change made inside the file, with formatting kept.',
      'You want an automatic check on numbers, dates and names.',
    ],
    faq: [
      {
        q: 'Which AI does SlideDeck use?',
        a: 'It uses AI models through a gateway. Free models are used first for small tasks, and free models may keep what they receive. The About page explains this.',
      },
      {
        q: 'Can I ask SlideDeck anything?',
        a: 'Slidey, the assistant on the site, answers questions about the tools and suggests which one to use. It does not edit your deck by itself.',
      },
    ],
    guides: [
      'make-powerpoint-text-shorter',
      'change-tone-of-powerpoint-text',
      'write-speaker-notes-with-ai',
    ],
    tools: ['tighten-text', 'tone', 'speaker-notes'],
  },
];

import { OTHER_COMPARISONS } from './i18n';

export const COMPARISONS: readonly Comparison[] = [...EN_COMPARISONS, ...OTHER_COMPARISONS];
export const comparisonsFor = (lang: import('../langs').Lang): Comparison[] =>
  COMPARISONS.filter((c) => (c.lang ?? 'en') === lang);
