/**
 * Real questions people type, each answered in 40 to 60 words (the first thing under its H2, so
 * answer engines can quote it). Keyed by guide slug; merged into the guides in `index.ts`.
 */
export const QA: Record<string, readonly { q: string; a: string }[]> = {
  'compress-pptx-file': [
    {
      q: 'How do I compress a PowerPoint without losing quality?',
      a: 'Resize the pictures to the size they are shown at instead of lowering quality everywhere. The Compress tool does this at 150 pixels per inch on Balanced, keeps transparent pictures as PNG and stores duplicate pictures once, so slides look the same on screens and projectors while the file gets smaller.',
    },
    {
      q: 'Can I compress a PPTX file online for free?',
      a: 'Yes. The Compress tool on SlideDeck is free, needs no sign-up and adds no watermark. It runs in your browser, so the deck is not uploaded to a server. You drop the .pptx file, pick a level, and download a smaller copy while your original stays unchanged.',
    },
  ],
  'reduce-powerpoint-file-size': [
    {
      q: 'Why is my PowerPoint file so big?',
      a: 'Most of the size is pictures. A phone photo can be thousands of pixels wide while the slide shows it small, so the file carries pixels nobody sees. Repeated copies of the same picture, unused layouts and embedded video add more. Check pictures first, because they are the cause in most decks.',
    },
    {
      q: 'What can I do when a PowerPoint is too large to email?',
      a: 'Shrink the pictures with a compress tool, then check the new size against the mailbox limit. If it is still too big, split the deck into two files, remove video, or share a link to a cloud copy instead of attaching the file. Compressing and splitting are both free here.',
    },
  ],
  'merge-ppt-files': [
    {
      q: 'Can I merge two PowerPoints and keep the formatting?',
      a: 'Yes. Merging with the Merge tool keeps each deck’s own layouts, theme, pictures, charts and notes, so every slide looks as it did in its source file. Copy and paste often changes fonts and colours, because the slide takes on the design of the deck it lands in.',
    },
    {
      q: 'How do I combine PPT files into one online for free?',
      a: 'Open the free Merge tool, drop 2 to 20 .pptx files, drag them into the order you want and press Merge. You download one combined deck, with each file as its own section. It runs in your browser, so your files are not uploaded and no sign-up is needed.',
    },
  ],
  'split-powerpoint-presentation': [
    {
      q: 'How do I split a PowerPoint into separate files?',
      a: 'Use the Split tool: drop your .pptx, choose every few slides, ranges such as 1-5 and 6-12, sections, and press Split. Each part keeps its design, pictures and speaker notes. One file downloads as a .pptx, and several files download together in one ZIP.',
    },
    {
      q: 'Can I save each slide as a separate file?',
      a: 'Yes. Choose one file per slide in the Split tool and each slide becomes its own .pptx, with its layout, theme, pictures and notes. All files arrive in a single ZIP, named in slide order. Layouts and pictures that a slide does not use are left out.',
    },
  ],
  'extract-images-from-pptx': [
    {
      q: 'How do I extract images from a PowerPoint?',
      a: 'Drop the .pptx into the free Extract tool, tick Images and download the ZIP. Pictures are saved exactly as stored in the deck, named by slide such as slide-03-image-1.png, and a picture used on several slides is saved once. Renaming the file to .zip also works but loses the slide names.',
    },
    {
      q: 'How do I extract text or speaker notes from a PPTX?',
      a: 'Tick Slide text and Speaker notes in the Extract tool and choose a format: Markdown, plain text, CSV or JSON. Each slide’s title comes first, then the rest of its text from top to bottom. Tables stay tables in Markdown and become rows in CSV.',
    },
  ],
  'pdf-to-powerpoint': [
    {
      q: 'How do I convert a PDF to PowerPoint online for free?',
      a: 'Open the free PDF to PPT tool, drop your PDF and press Convert. You get a .pptx with one slide per page, in order. Each page is a sharp picture, so it looks exactly like the PDF, and the page text is copied into the speaker notes.',
    },
    {
      q: 'Can I edit the text after converting a PDF to PPT?',
      a: 'Not on the slide yet. Each page becomes a picture, so its text is part of the image. The page text is in the speaker notes, ready to copy into a text box. Editable slides need text recognition, which is planned for later.',
    },
  ],
  'remove-metadata-from-powerpoint': [
    {
      q: 'How do I remove the author name from a PPTX?',
      a: 'Use the Clean file tool and tick Author and company details. It removes the author, company and custom properties from the file and gives you a clean copy, while every slide keeps looking the same. PowerPoint’s own Inspect Document command, under File and Info, also does this.',
    },
    {
      q: 'How do I remove hidden slides, comments and notes before sharing?',
      a: 'Tick Hidden slides, Comments and Speaker notes in the Clean file tool and press Clean. Those items are deleted from the new copy, and unused layouts and pictures go too. Your original file stays as it was, so keep it if you still need the notes.',
    },
  ],
  'fix-fonts-in-powerpoint': [
    {
      q: 'How do I change all fonts in PowerPoint at once?',
      a: 'Replace Fonts in PowerPoint changes one font at a time. The Fix fonts tool looks at the whole deck, picks one heading font and one body font, and sets them through the theme so every slide follows. Code, symbol and icon fonts are kept on purpose.',
    },
    {
      q: 'Why does my PowerPoint have so many different fonts?',
      a: 'Fonts multiply when slides are pasted between decks, because each slide brings its own font names. After a few rounds, one deck can hold six or seven fonts nobody chose. Exports from other tools can add more, such as font names that include a style like Bold.',
    },
  ],
  'uneven-text-sizes-in-powerpoint': [
    {
      q: 'Why does my PowerPoint have different font sizes on every slide?',
      a: 'Sizes drift when slides come from several people or decks, and when text is shrunk by hand to fit a box. Text sized by hand ignores the slide master, so editing the master does not fix it. The Font sizes tool sets one size per role across all slides.',
    },
    {
      q: 'What is a good minimum font size for slides?',
      a: 'A common rule is nothing under 12 pt, titles around 32 pt and body text around 20 pt. The Font sizes tool uses exactly those defaults and lets you change them. Projected slides are easier to read with larger text, so go up before you go down.',
    },
  ],
  'fix-text-overflowing-boxes-in-powerpoint': [
    {
      q: 'Why is text overflowing in my PowerPoint?',
      a: 'The box is too small for its text, or a font change made the same words wider. Pasting slides between decks and translating text also cause it. The text then runs past the box edge or over other shapes. Shortening the wording is often better than shrinking the font.',
    },
    {
      q: 'How do I make PowerPoint text fit without shrinking it?',
      a: 'Shorten the wording so it fits at a readable size. The Tighten text tool makes wordy paragraphs about a third shorter and lists each change so you can leave any out. You can also enlarge the box, split the slide in two, or move some text to the speaker notes.',
    },
  ],
  'fix-stretched-images-in-powerpoint': [
    {
      q: 'Why are my images stretched in PowerPoint?',
      a: 'A picture gets stretched when someone drags a side handle instead of a corner handle, or when slides are moved between decks of different shapes. The picture is then drawn at different proportions from the original file. Corner handles keep the proportions, and a fix tool can restore them.',
    },
    {
      q: 'How do I fix a stretched picture without cropping it?',
      a: 'Fit the picture inside its current box at its real proportions and centre it. The Stretched images tool does this for every picture in the deck, never grows a picture past its box and keeps any crops you made. Pictures stretched a lot on purpose, like bands, are left alone.',
    },
  ],
  'add-slide-numbers-in-powerpoint': [
    {
      q: 'How do I add slide numbers in PowerPoint?',
      a: 'In PowerPoint, choose Insert, then Header and Footer, tick Slide number and apply to all. That fails on decks whose layouts have no number spot. The Slide numbers and footer tool adds numbers on every slide where each layout puts them, and skips title slides by default.',
    },
    {
      q: 'How do I start slide numbers from a different number?',
      a: 'In PowerPoint, open Design, then Slide Size, then Custom Slide Size, and set Number slides from to your starting number. This changes the first number shown, and every later number follows it. The tool here adds or removes numbers but does not change where numbering starts.',
    },
  ],
  'convert-4-3-to-16-9-powerpoint': [
    {
      q: 'How do I convert PowerPoint from 4:3 to 16:9 without stretching?',
      a: 'Use the 4:3 to 16:9 tool. It refits layouts and master slides, keeps pictures, charts, tables and logos at their proportions and centres them, and trims slide-filling pictures evenly at the edges instead of stretching them. PowerPoint’s own Slide Size command asks you to choose between maximise and ensure fit.',
    },
    {
      q: 'Why does my 4:3 PowerPoint show black bars on a widescreen screen?',
      a: 'A 4:3 slide is almost square, while most screens and projectors are 16:9, so the unused sides show as black bars. Changing the deck to 16:9 fills the screen. Going the other way, from 16:9 to 4:3, fits old projectors and may push wide content past the edges.',
    },
  ],
  'fix-canva-powerpoint-export': [
    {
      q: 'Why are the fonts wrong in my Canva PPTX?',
      a: 'Canva and some other exporters write the style into the font name, such as Montserrat Bold. PowerPoint then looks for a font by that exact name and falls back to another font if it is missing. The fix is Montserrat with bold switched on, and the font installed on the computer.',
    },
    {
      q: 'What problems come up when I export Google Slides to PowerPoint?',
      a: 'Common problems are text split into one box per line, font names PowerPoint does not know, slides without real titles and pictures cut into tiles. The Fix Canva/Google exports tool repairs the first three when the text looks identical afterwards, and lists tiles instead of changing them.',
    },
  ],
  'make-powerpoint-look-professional': [
    {
      q: 'How do I make my PowerPoint look professional quickly?',
      a: 'Make the small things consistent: one heading font and one body font, even text sizes, theme colours, aligned shapes, undistorted pictures and slide numbers. Make it professional runs those fixes in one pass, checks each against your original and gives a report of what changed and what it left for you.',
    },
    {
      q: 'What is a PowerPoint Designer alternative that fixes an existing deck?',
      a: 'PowerPoint Designer suggests new layouts for one slide at a time. A repair tool such as SlideDeck instead fixes inconsistencies across a whole existing deck and keeps your design. They solve different problems, and the output stays a normal PowerPoint file, so you can use both.',
    },
  ],
  'check-powerpoint-quality-before-sharing': [
    {
      q: 'How do I check a PowerPoint for mistakes before sending it?',
      a: 'Run it through the free Quality scan. It gives a score out of 100 and lists, slide by slide, small text, low contrast, crowded slides, spelling, off-slide shapes, large pictures, hidden slides and leftover notes. It only reads your deck, so nothing changes in your file.',
    },
    {
      q: 'Is there a free PowerPoint checker for India?',
      a: 'Yes. The Quality scan is free and needs no sign-up, which suits teams and students in India who want a quick check. It runs in your browser, so your file is not uploaded, and only short flagged snippets go to the AI that checks the findings.',
    },
  ],
  'translate-powerpoint-to-hindi': [
    {
      q: 'How do I translate a PPTX and keep the formatting?',
      a: 'Translate inside the file instead of copying text out. The Translate tool replaces the text paragraph by paragraph, so bold, bullets, colours and box positions stay. Text that gets longer is shrunk to fit, never below 60 percent, and any box that would need more stays in the original language.',
    },
    {
      q: 'Can I translate a PowerPoint to Hindi for free?',
      a: 'Translate comes with a Max pass, which you can buy for a day, a month or a year without signing up. The free file tools and the Quality scan do not need a pass. Translated text is listed before and after, and you can leave out any line.',
    },
  ],
  'make-powerpoint-text-shorter': [
    {
      q: 'How do I make PowerPoint text shorter with AI?',
      a: 'Use the Tighten text tool. It shortens body paragraphs of 8 words or more by about a third on the default setting, with lighter and stronger levels available. Numbers, names and links are kept exactly, and every change is listed before and after so you can leave any out.',
    },
    {
      q: 'How much text should be on a slide?',
      a: 'Keep to one idea per slide and a few short bullets, because people read slides while listening. There is no fixed word limit, but if text needs a font smaller than 18 to 20 pt to fit, it is usually too long. Move detail to the speaker notes.',
    },
  ],
  'change-tone-of-powerpoint-text': [
    {
      q: 'How do I change the tone of a presentation with AI?',
      a: 'Use the Tone tool: drop your deck, choose formal, friendly, persuasive or neutral, and press Change tone. The wording of the body text changes while facts, numbers and names stay the same. Each rewrite is listed so you can untick any that do not sound right.',
    },
    {
      q: 'Will changing the tone alter my numbers or claims?',
      a: 'It should not. Numbers, dates, amounts, percentages, names and web addresses are checked automatically, and a rewrite that changes one is refused and listed. Persuasive wording can still sound stronger, so read the result and untick lines that promise more than you can.',
    },
  ],
  'write-speaker-notes-with-ai': [
    {
      q: 'How do I generate speaker notes with AI?',
      a: 'Use the Speaker notes tool: drop your deck, choose short, medium or detailed, and press Write speaker notes. Each slide gets a draft of what to say, written from the slide’s own text. Your slides are not changed, and slides that already have notes keep them.',
    },
    {
      q: 'Are AI speaker notes accurate?',
      a: 'They are a first draft built only from what is on each slide, and a note that uses a number not on the slide is refused. They cannot know your stories or audience, so read each note and add your own examples before you rehearse with them.',
    },
  ],
  'turn-numbers-into-charts-powerpoint': [
    {
      q: 'How do I convert a table to a chart in PowerPoint?',
      a: 'Drop the deck into the Make charts tool. Every table and every list of labels and numbers, such as Mobile: 45%, becomes a native chart next to it. No Excel file is needed. In PowerPoint itself you would select the table, copy it to a chart’s data sheet and pick a chart type by hand.',
    },
    {
      q: 'Can I edit the chart afterwards?',
      a: 'Yes. The result is a native PowerPoint chart in your theme colours and fonts, with its data in an embedded sheet. Click the chart and choose Edit Data to change numbers, or change the chart type from the Chart Design tab like any chart you made yourself.',
    },
  ],
  'turn-slide-into-infographic': [
    {
      q: 'How do I turn bullet points into an infographic in PowerPoint?',
      a: 'Use the Infographics tool: pick the slide, pick a style such as steps, timeline or comparison, check how your bullets are placed and build it. The result is made of native shapes and text boxes in your theme colours, so you can edit it in PowerPoint like anything else.',
    },
    {
      q: 'Does an infographic replace my original slide?',
      a: 'Not by default. The infographic goes on a new slide right after the original, which is kept as it is. You can choose to replace the slide’s text instead, in which case its title, speaker notes and pictures stay in place.',
    },
  ],
  'align-shapes-in-powerpoint': [
    {
      q: 'How do I align shapes in PowerPoint on all slides?',
      a: 'PowerPoint aligns only the shapes you select, one slide at a time, using Align and Distribute under Arrange. The Alignment and spacing tool does the whole deck in one pass: edges that nearly line up snap together and gaps in rows and columns are evened out, with every move listed.',
    },
    {
      q: 'How do I space shapes evenly in PowerPoint?',
      a: 'Select three or more shapes, then choose Distribute Horizontally or Distribute Vertically under Arrange, Align. That works on one selection at a time. For a whole deck, the Alignment and spacing tool evens out the gaps in every row and column that is already almost even.',
    },
  ],
  'powerpoint-to-markdown': [
    {
      q: 'How do I convert a PowerPoint to Markdown for free?',
      a: 'Drop the .pptx into the free PPT to Markdown tool and press Convert. Slide titles become headings, bullets keep their levels, and tables and speaker notes are included. Pictures come in a ZIP with an images folder. The conversion runs in your browser, so the file is not uploaded.',
    },
    {
      q: 'Can I give a PowerPoint to ChatGPT or put it in Git as Markdown?',
      a: 'Yes. Markdown is plain text, so it can be pasted into AI chats, committed to Git or opened in wikis and note apps. Convert the deck, then use the .md file. Pictures are linked from the images folder, so keep that folder next to the .md file.',
    },
  ],
  'powerpoint-tables-to-excel': [
    {
      q: 'How do I copy all tables from a PowerPoint into Excel?',
      a: 'Drop the .pptx into the free Tables to Excel tool and press Convert. Every table becomes its own sheet, named like Slide 3 Table 1, in one .xlsx file. Numbers are stored as numbers, merged cells are kept and the first row is bold, so the data is ready to use.',
    },
    {
      q: 'Why do numbers pasted from PowerPoint not add up in Excel?',
      a: 'Pasted cells often arrive as text, so Excel cannot sum them. This tool saves clear numbers, percentages and amounts as real numbers. Codes with leading zeros and phone numbers stay as text on purpose, so that 007 does not turn into 7.',
    },
  ],
  'add-logo-to-powerpoint': [
    {
      q: 'How do I add a logo to every slide in PowerPoint?',
      a: 'Drop your deck into the free Add logo or watermark tool, choose your logo and press Add logo. It goes on each slide in the corner you pick, clear of your content, and stays an ordinary picture you can move. Putting it on the slide master is also possible under More options.',
    },
    {
      q: 'How do I add a DRAFT or CONFIDENTIAL watermark to a PowerPoint?',
      a: 'Switch to Watermark text, type DRAFT or CONFIDENTIAL and press Add watermark. The text is placed across the centre of each slide at an angle, faint enough to read through, in your theme font. It is a normal text box, so you can edit or delete it in PowerPoint.',
    },
  ],
};
