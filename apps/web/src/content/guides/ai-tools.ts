import type { Guide } from './types';

const AI_PRIVACY = {
  q: 'Is my file uploaded?',
  a: 'No. Your file stays on your device and is read in your browser. Only the slide text the tool works on is sent to our AI. We do not store it, but the free AI models we use first may keep what they receive.',
};

export const AI_GUIDES: readonly Guide[] = [
  {
    slug: 'translate-powerpoint-to-hindi',
    lang: 'en',
    group: 'ai',
    title: 'How to translate a PowerPoint to Hindi and other languages',
    description:
      'Translate a PowerPoint into Hindi, Arabic, Chinese, Japanese, French, Spanish, German, Portuguese, Italian or English with the layout kept. Review every line before download.',
    tool: 'translate',
    cta: 'Translate my deck',
    answer:
      'Open the Translate tool, drop your deck, choose the language and download the translated copy. Slide text, speaker notes and alt text are translated, and boxes keep their size and place.',
    why: [
      'Copying text into a translator and back is slow, and it loses formatting. Translating inside the file keeps bold, bullets, colours and the position of every box.',
      'Languages differ in length. Longer text is shrunk to fit, never below 60 percent of its size. A box that would need more stays in the original language and is listed, so you can decide.',
    ],
    steps: [
      'Open the Translate tool and drop your .pptx file.',
      'Choose the language to translate into: English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese or Italian.',
      'Press Translate. Long decks are sent to the AI in small batches, so it can take a little while.',
      'Open Details. Every translation is listed before and after, and you can leave out any you do not want.',
      'Download the translated deck and read it through, ideally with someone who speaks the language.',
    ],
    problems: [
      {
        problem: 'Some boxes are still in English.',
        fix: 'Text that would not fit after translation stays in the original language and is listed. Enlarge the box or shorten the text, then run it again.',
      },
      {
        problem: 'Names and numbers look different.',
        fix: 'Numbers, dates, amounts and web addresses are checked automatically, and a translation that changes one is refused and listed.',
      },
      {
        problem: 'Arabic text runs the wrong way.',
        fix: 'Arabic text is set right to left. Check bullets and tables, which may need a nudge in PowerPoint.',
      },
      {
        problem: 'The Hindi font looks odd.',
        fix: 'Run Fix fonts afterwards, which gives text in other scripts a suitable font.',
      },
    ],
    faq: [
      AI_PRIVACY,
      {
        q: 'Which languages are supported?',
        a: 'English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese and Italian.',
      },
      {
        q: 'Can I trust the translation?',
        a: 'It is a good first draft, and every line is listed so you can review it. For anything important, have a speaker of the language read it.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Translate comes with a Max pass, for a day, a month or a year, with no sign-up.',
      },
    ],
    check: [
      'Read the whole deck once in the new language, not only the first slides.',
      'Check titles, since short headings are where a literal translation can sound odd.',
      'Check that company names, product names and abbreviations stayed as you want them.',
      'Compare slides with long text to see that shrunken text is still readable.',
    ],
    related: [
      'fix-fonts-in-powerpoint',
      'write-speaker-notes-with-ai',
      'make-powerpoint-text-shorter',
    ],
  },
  {
    slug: 'make-powerpoint-text-shorter',
    lang: 'en',
    group: 'ai',
    title: 'How to make PowerPoint text shorter with AI',
    description:
      'Shorten wordy slide text with AI at light, medium or strong strength. Numbers, names and links are kept exactly and every change is listed so you can leave any out.',
    tool: 'tighten-text',
    cta: 'Tighten my text',
    answer:
      'Open the Tighten text tool, drop your deck and press the button. Body text gets about a third shorter by default, and you can pick a lighter or stronger setting under More options.',
    why: [
      'Slides with long sentences are read, not seen. Shorter bullets also let text sit at a larger size, which is easier to read from a distance.',
      'The tool only works on body paragraphs of 8 words or more. Titles, footers, tables, code and paragraphs with mixed formatting, such as a bold lead-in, are kept as they are and listed.',
      'Start with the default strength and read the result before you try a stronger one, because over-trimming is easier to spot than to undo. A useful rule is one idea per bullet. If a bullet carries two ideas, it is usually better split in two than squeezed into one, and you can do that by hand after the tool has trimmed the wording.',
    ],
    steps: [
      'Open the Tighten text tool and drop your .pptx file.',
      'Choose a strength under More options, or keep the default.',
      'Press Tighten text.',
      'Open Details and read each change before and after. Untick the ones you do not want.',
      'Update the download and open the deck in PowerPoint.',
    ],
    problems: [
      {
        problem: 'A paragraph was not changed.',
        fix: 'Paragraphs under 8 words, titles, tables and mixed formatting are left as they are.',
      },
      {
        problem: 'The meaning changed a little.',
        fix: 'Untick that change in Details. You stay in control of every line.',
      },
      {
        problem: 'A figure disappeared.',
        fix: 'It cannot. Numbers, dates, amounts, percentages, names and web addresses are checked, and a rewrite that changes one is refused.',
      },
      {
        problem: 'The new text is the wrong tone.',
        fix: 'Use the Tone tool afterwards to make it formal, friendly, persuasive or neutral.',
      },
    ],
    faq: [
      AI_PRIVACY,
      {
        q: 'Can the AI change my numbers?',
        a: 'No. A suggestion that changes, drops or adds one is refused and listed with the reason.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Tighten text comes with a Premium pass.',
      },
    ],
    check: [
      'Read each changed paragraph and make sure the point of the sentence is still there.',
      'Check that slide numbers, dates and names are the same as before.',
      'Look at slides that had the most text to see whether the fit is better.',
      'Run Font sizes afterwards if you want the shorter text at a larger, even size.',
    ],
    related: [
      'fix-text-overflowing-boxes-in-powerpoint',
      'change-tone-of-powerpoint-text',
      'uneven-text-sizes-in-powerpoint',
    ],
  },
  {
    slug: 'change-tone-of-powerpoint-text',
    lang: 'en',
    group: 'ai',
    title: 'How to change the tone of PowerPoint text with AI',
    description:
      'Rewrite slide text to sound formal, friendly, persuasive or neutral with AI while the facts stay exactly the same. Every change is listed and can be left out.',
    tool: 'tone',
    cta: 'Change the tone',
    answer:
      'Open the Tone tool, drop your deck, pick formal, friendly, persuasive or neutral and press Change tone. The wording changes and the facts stay the same.',
    why: [
      'The same deck often has to go to different readers: a formal version for a board, a friendlier one for a team. Rewriting every line by hand takes hours.',
      'Rewrites stay close to the original length, and one that grows too much is refused. The formatting of each paragraph is kept, so the slide still looks the same.',
      'The same facts can read as cold or as warm depending on a few words. Tone changes work best on body text. Names, numbers and technical terms are kept exactly. It helps to decide the audience first, then pick the tone that suits it: formal for a board or a regulator, friendly for a team, persuasive for a pitch and neutral for a report. If you are unsure, start with neutral and read the result before trying a stronger voice.',
    ],
    steps: [
      'Open the Tone tool and drop your .pptx file.',
      'Pick a tone: formal, friendly, persuasive or neutral.',
      'Press Change tone.',
      'Read the list under Details. Untick any rewrite you do not like.',
      'Download the deck and read the first slides aloud to check that it sounds right.',
    ],
    problems: [
      {
        problem: 'A line sounds unnatural.',
        fix: 'Untick it in Details and keep your own wording for that line.',
      },
      {
        problem: 'A company name or product name changed.',
        fix: 'Names are checked automatically, and a rewrite that changes one is refused.',
      },
      {
        problem: 'The text grew and no longer fits.',
        fix: 'A rewrite that grows too much is refused. If a line is just tight, run Tighten text on it.',
      },
      {
        problem: 'You need another language too.',
        fix: 'Change the tone first, then translate the result.',
      },
    ],
    faq: [
      AI_PRIVACY,
      {
        q: 'Will the text still fit?',
        a: 'Rewrites stay close to the original length, and one that grows too much is refused.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Tone comes with a Premium pass.',
      },
    ],
    check: [
      'Read the first three slides aloud, where tone is noticed first.',
      'Check that jargon your audience expects was not replaced.',
      'Check that every claim is still the same claim. Persuasive wording should not add promises.',
      'Compare the new deck with the original once for length and fit.',
    ],
    related: [
      'make-powerpoint-text-shorter',
      'translate-powerpoint-to-hindi',
      'write-speaker-notes-with-ai',
    ],
  },
  {
    slug: 'write-speaker-notes-with-ai',
    lang: 'en',
    group: 'ai',
    title: 'How to write PowerPoint speaker notes with AI',
    description:
      'Draft speaker notes for every slide with AI, short, medium or detailed, from what is on the slide. Existing notes are kept unless you choose to replace them.',
    tool: 'speaker-notes',
    cta: 'Write my speaker notes',
    answer:
      'Open the Speaker notes tool, drop your deck and press Write speaker notes. Each slide gets a draft of what to say, written from what is on that slide, and your slides themselves are not changed.',
    why: [
      'Notes make a talk easier to give and a deck easier to hand over, but most decks have none. A draft gives you something to edit instead of a blank box.',
      'Notes may only use numbers that are on the slide. A note with a number from elsewhere is refused and listed, so a draft cannot invent a figure.',
      'Treat the result as a first draft. Good notes are in your voice and carry the stories and examples only you know, so the draft is best used to remember the structure of what each slide is for.',
    ],
    steps: [
      'Open the Speaker notes tool and drop your .pptx file.',
      'Under More options, choose the length (short, medium or detailed), the language and which slides.',
      'Press Write speaker notes.',
      'Open Details and read each note. Untick any you do not want.',
      'Download the deck and read the notes in PowerPoint’s notes pane. Make them sound like you.',
    ],
    problems: [
      {
        problem: 'A slide already had notes.',
        fix: 'Existing notes are kept unless you tick Replace existing notes.',
      },
      {
        problem: 'A slide with only a picture got a thin note.',
        fix: 'The notes come from the text on the slide. A slide with little text gives little to work with, so add a line yourself.',
      },
      {
        problem: 'The notes are in the wrong language.',
        fix: 'Pick the language under More options and run it again.',
      },
      {
        problem: 'You do not want notes on every slide.',
        fix: 'Choose the slides under More options.',
      },
    ],
    faq: [
      AI_PRIVACY,
      {
        q: 'Will it change my slides?',
        a: 'No. Only the notes are written. Slides that already have notes keep them unless you tick Replace existing notes.',
      },
      {
        q: 'Can the notes contain numbers that are not on the slide?',
        a: 'No. Notes with other numbers are refused and listed.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Speaker notes comes with a Max pass.',
      },
    ],
    check: [
      'Read the notes for your opening and closing slides first.',
      'Add your own examples and stories, which no draft can supply.',
      'Check that every number in a note matches the slide.',
      'Print the notes pages or open presenter view to rehearse with them once.',
    ],
    related: [
      'translate-powerpoint-to-hindi',
      'change-tone-of-powerpoint-text',
      'turn-slide-into-infographic',
    ],
  },
  {
    slug: 'turn-numbers-into-charts-powerpoint',
    lang: 'en',
    group: 'ai',
    title: 'How to turn numbers on a slide into a chart in PowerPoint',
    description:
      'Turn a table, or a list like Mobile: 45%, on a PowerPoint slide into a native, editable chart. No Excel file needed. Every number is taken from your slide.',
    tool: 'data-to-chart',
    cta: 'Make charts from my deck',
    answer:
      'Open the Make charts tool and drop your deck. Every table, and every list such as Mobile: 45%, becomes a native chart next to it, and no Excel file is needed.',
    why: [
      'Numbers in a table are hard to read at a glance. A chart shows the difference at once, but building one by hand means retyping the numbers into a sheet.',
      'The AI only chooses the chart type and a title. Every number comes straight from your slide, and the chart is checked against it before you can download.',
    ],
    steps: [
      'Open the Make charts tool and drop your .pptx file.',
      'Press Make charts.',
      'The tool finds tables and lists of labels and numbers, and builds a chart for each. With several lists on one slide, the best one is charted.',
      'Open Details to see each chart. Leave out the ones you do not want.',
      'Download the deck. Click a chart in PowerPoint to edit its data in the embedded sheet.',
    ],
    problems: [
      {
        problem: 'A table was not turned into a chart.',
        fix: 'Tables with merged or empty cells, text instead of numbers or mixed units are listed and kept as they are.',
      },
      {
        problem: 'The chart type is not the one you wanted.',
        fix: 'Change the chart type in PowerPoint. It is a native chart, so the usual chart tools work.',
      },
      {
        problem: 'The colours do not match your brand.',
        fix: 'Charts use your theme colours and fonts. Run Colours and theme first if your theme is off.',
      },
      {
        problem: 'The numbers are in a picture.',
        fix: 'Numbers inside a picture cannot be read as data. Retype them into a table on the slide first.',
      },
    ],
    faq: [
      AI_PRIVACY,
      {
        q: 'Can the AI change my numbers?',
        a: 'No. It only chooses the chart type and a title. Every number is taken from your slide and checked.',
      },
      {
        q: 'Can I edit the chart afterwards?',
        a: 'Yes. It is a native PowerPoint chart with its data in an embedded sheet.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Make charts comes with a Max pass.',
      },
    ],
    check: [
      'Check each chart against its table, number by number, for the slides that matter most.',
      'Check that labels are readable and that the chart type fits the story.',
      'Decide whether to keep the original table. Many people keep both.',
      'Right-click a chart in PowerPoint and open its data to confirm the values.',
    ],
    related: [
      'turn-slide-into-infographic',
      'make-powerpoint-look-professional',
      'write-speaker-notes-with-ai',
    ],
  },
  {
    slug: 'turn-slide-into-infographic',
    lang: 'en',
    group: 'ai',
    title: 'How to turn a PowerPoint slide into an infographic',
    description:
      'Turn a slide of bullet points into a clean infographic made of native, editable PowerPoint shapes. Pick a style, review how your text is placed, then build.',
    tool: 'infographics',
    cta: 'Make an infographic',
    answer:
      'Open the Infographics tool, drop your deck, pick the slide and pick a style from the gallery. The slide’s text is placed into the style, using native PowerPoint shapes and text boxes in your theme colours and fonts.',
    why: [
      'A list of five bullets is easy to write and hard to remember. A process, a timeline or a set of cards shows the same content with structure.',
      'The result is never a picture. It is grouped shapes, so you can ungroup it and move or restyle any part in PowerPoint.',
    ],
    steps: [
      'Open the Infographics tool and drop your .pptx file.',
      'Pick the slide you want to rebuild.',
      'Pick a style from the gallery. The previews are drawn with your slide’s own text.',
      'Review how your text is placed. You can edit or remove an item.',
      'Build it and download. By default the infographic goes on a new slide right after the original, which is kept.',
    ],
    problems: [
      {
        problem: 'The style does not suit the content.',
        fix: 'Try another style from the gallery. Some suit steps, others comparisons or numbers.',
      },
      {
        problem: 'You wanted to replace the slide.',
        fix: 'Choose to replace the slide’s text instead. Its title, speaker notes and pictures stay.',
      },
      {
        problem: 'A label is too long for the shape.',
        fix: 'Edit the item in the review step, or shorten the text with the Tighten text tool first.',
      },
      {
        problem: 'The colours are not what you expected.',
        fix: 'The shapes use your deck’s theme colours. Change the palette with the Colours and theme tool.',
      },
    ],
    faq: [
      AI_PRIVACY,
      {
        q: 'Does the AI rewrite my text?',
        a: 'No. It only places your slide’s text into the style and may write a short heading. Numbers, dates, amounts and web addresses are checked against your slide before anything is built.',
      },
      {
        q: 'Can I edit the infographic in PowerPoint?',
        a: 'Yes. It is made of native shapes and text boxes, grouped together. Ungroup it to move or restyle any part.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Infographics comes with a Max pass.',
      },
    ],
    check: [
      'Check that every item from your bullets is in the infographic.',
      'Look at line lengths. Short labels look best in shapes.',
      'Ungroup one infographic to see how it is built, then group it again.',
      'Delete the original slide only after you are happy with the new one.',
    ],
    related: [
      'turn-numbers-into-charts-powerpoint',
      'make-powerpoint-text-shorter',
      'make-powerpoint-look-professional',
    ],
  },
];
