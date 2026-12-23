import type { Guide } from './types';

export const FILE_GUIDES: readonly Guide[] = [
  {
    slug: 'compress-pptx-file',
    lang: 'en',
    group: 'file',
    title: 'How to compress a PowerPoint without losing quality',
    description:
      'Compress a PPTX file in your browser: pictures are resized to the size they are shown at, duplicates stored once, unused parts removed. Free, no sign-up.',
    tool: 'compress',
    cta: 'Compress my deck',
    answer:
      'Open the Compress tool, drop your .pptx file, choose a level and download the smaller copy. Pictures are resized to the size they are shown at on the slide, and your slides themselves are not changed.',
    why: [
      'Almost all of the weight of a PowerPoint file is pictures. A photo taken on a phone can be several thousand pixels wide, while the slide shows it at a fraction of that, so the file carries pixels nobody ever sees.',
      'The tool runs in your browser, so the deck is not uploaded. Your original file is never touched: you get a new file next to it.',
    ],
    steps: [
      'Open the Compress tool and drop your .pptx file on the page, or press the button to choose it.',
      'Pick a level: Balanced (recommended) resizes each picture to 150 pixels per inch at the size it is shown, Smallest file suits email, and Best quality suits print and big screens.',
      'Press Compress and wait for the report. It lists how many pictures were resized, how many duplicates were merged and how much space was saved.',
      'Download the new file and open it in PowerPoint to check a few slides.',
      'Keep the original until you are happy with the result, then send the smaller copy.',
    ],
    problems: [
      {
        problem: 'The file did not get much smaller.',
        fix: 'Audio and video are kept as they are and listed in the report. If your deck is mostly video, trim or link the video before compressing.',
      },
      {
        problem: 'A picture looks softer than before.',
        fix: 'Try Best quality. Pictures with transparency stay PNG, so logos keep clean edges.',
      },
      {
        problem: 'The deck is still too big to email.',
        fix: 'Split it into two files with the Split tool, or share a link to a cloud copy instead of attaching it.',
      },
      {
        problem: 'The file has macros (.pptm).',
        fix: 'Run Clean file first if you want the macros removed, then compress the clean copy.',
      },
    ],
    faq: [
      {
        q: 'Is my file uploaded to a server?',
        a: 'No. Compress runs in your browser, so your file stays on your device and nothing is stored.',
      },
      {
        q: 'Will my slides change?',
        a: 'Only the picture files inside the deck are resized. Text, layout and design stay as they were.',
      },
      {
        q: 'What else makes the file smaller?',
        a: 'Identical pictures are stored once, and layouts and pictures that nothing uses are removed.',
      },
      {
        q: 'Is it free?',
        a: 'Yes. Compress is free, with no sign-up and no watermark.',
      },
    ],
    check: [
      'Open the compressed deck next to the original and compare the slides with the most photos.',
      'Check that logos and screenshots with small text are still sharp, since these show defects first.',
      'Compare the two file sizes. If the saving is small, the deck is probably mostly text or video and there is little left to remove.',
      'Keep the original until the deck has been presented once without trouble.',
    ],
    related: [
      'reduce-powerpoint-file-size',
      'split-powerpoint-presentation',
      'remove-metadata-from-powerpoint',
    ],
  },
  {
    slug: 'reduce-powerpoint-file-size',
    lang: 'en',
    group: 'file',
    title: 'PowerPoint too large to email? How to reduce file size',
    description:
      'Why a PowerPoint file gets so big and the quickest ways to make it smaller: resize pictures, remove unused layouts, clean hidden data. A free tool does it in your browser.',
    tool: 'compress',
    cta: 'Reduce my file size',
    answer:
      'The fastest way to reduce a PowerPoint file size is to shrink its pictures, because pictures are usually most of the file. Drop the deck into the free Compress tool, or use the Compress Pictures command inside PowerPoint on the Picture Format tab.',
    why: [
      'A deck grows for three common reasons: large pictures, the same picture pasted many times, and leftovers such as unused layouts, old themes and hidden slides. Video and audio add a lot more, but they are the least safe things to shrink.',
      'It helps to work out which one applies to you before you change anything. Pictures are the cause in most decks.',
    ],
    steps: [
      'Save a copy of the deck first, so you can go back.',
      'Use the Compress tool to resize every picture to the size it is shown at. It also stores identical pictures once and removes unused layouts.',
      'Check the report to see how many pictures changed and how much was saved.',
      'If the deck has hidden slides, old comments or speaker notes you do not need, run Clean file as well.',
      'Open the result in PowerPoint, flip through the slides and save it under a new name.',
    ],
    problems: [
      {
        problem: 'PowerPoint’s own compress option made pictures blurry.',
        fix: 'PowerPoint lets you choose a resolution. Pick a higher one, or compress with a level that keeps 150 pixels per inch at the shown size.',
      },
      {
        problem: 'The deck is large because of video.',
        fix: 'Video is kept as it is. Shorten the clip, lower its quality in a video editor, or link to it instead of embedding.',
      },
      {
        problem: 'Only part of the deck is heavy.',
        fix: 'Split the deck by slide ranges and compress just the heavy part.',
      },
      {
        problem: 'The size is the same after saving again.',
        fix: 'Saving does not remove unused pictures. Run the Compress tool, which removes layouts and pictures nothing uses.',
      },
    ],
    faq: [
      {
        q: 'How small can a deck get?',
        a: 'It depends on the pictures in it. A deck full of large photos shrinks a lot; a text-only deck shrinks very little because there is little to remove.',
      },
      {
        q: 'Does compressing change how my slides look?',
        a: 'Not at the size the pictures are shown. Each picture is resized to what its slide needs, and the slides themselves are not changed.',
      },
      {
        q: 'Is the original changed?',
        a: 'No. You download a new file and your original stays as it was.',
      },
    ],
    check: [
      'Look at the biggest pictures first. One 20 MB photo can outweigh fifty small ones.',
      'After compressing, save the deck once in PowerPoint and check the size again, since a re-save can change it slightly.',
      'If you share by email, check the size limit of the receiving mailbox, which is often lower than the sender’s.',
      'For very large decks, share a link to a cloud copy and send the small version as a backup.',
    ],
    related: [
      'compress-pptx-file',
      'remove-metadata-from-powerpoint',
      'split-powerpoint-presentation',
    ],
  },
  {
    slug: 'merge-ppt-files',
    lang: 'en',
    group: 'file',
    title: 'How to merge PowerPoint files into one (free, online)',
    description:
      'Merge several PowerPoint files into one deck and keep each deck’s own design. Choose the order, get one section per file. Free, in your browser, no sign-up.',
    tool: 'merge',
    cta: 'Merge my decks',
    answer:
      'Open the Merge tool, drop two or more .pptx files, put them in the order you want and download one combined deck. Each file brings its own layouts, theme, pictures and notes, so every slide looks as it did.',
    why: [
      'Copy and paste between decks often changes fonts and colours, because the slide takes on the design of the deck it lands in. Merging keeps each deck’s design instead, and gives each file its own section.',
      'PowerPoint also has a Reuse Slides command that can bring slides in one deck at a time. The Merge tool is quicker when you have many files.',
    ],
    steps: [
      'Open the Merge tool and drop all your .pptx files at once, or add them one by one.',
      'Drag the files into the order you want, or use the arrows. The first file sets the slide size of the result.',
      'Press Merge. Each file becomes a section named after its file name.',
      'Read the report. It lists anything that could not be carried over, such as macros.',
      'Download the merged deck and scroll through it in PowerPoint.',
    ],
    problems: [
      {
        problem: 'The decks have different slide sizes (4:3 and 16:9).',
        fix: 'The first file sets the slide size. Slides of another size keep their layout on it, and the report says so. To avoid that, convert the odd one out first with the 4:3 to 16:9 tool.',
      },
      {
        problem: 'The merged deck has many similar masters.',
        fix: 'Each deck keeps its own design, so a deck from the same template can leave a duplicate. This is safe, but the layouts list gets long.',
      },
      {
        problem: 'You want one common look after merging.',
        fix: 'Run Make it professional on the merged deck to bring fonts, sizes and colours together.',
      },
      {
        problem: 'You have more than 20 files.',
        fix: 'Merge in two rounds: combine groups of files first, then merge the results.',
      },
    ],
    faq: [
      {
        q: 'How many files can I merge?',
        a: 'From 2 up to 20 files at a time.',
      },
      {
        q: 'Do the slides keep their design?',
        a: 'Yes. Each deck brings its own layouts, theme, pictures, charts and notes.',
      },
      {
        q: 'What happens to macros?',
        a: 'Macros are removed and the merged deck is a normal .pptx file. The report says which files had them.',
      },
      {
        q: 'Are my files uploaded?',
        a: 'No. Merging runs in your browser, so your files stay on your device.',
      },
    ],
    check: [
      'Check the first slide of every section to confirm each deck kept its own look.',
      'Look at the section list in PowerPoint. Each file should appear as one section named after it.',
      'Run the Quality scan on the merged deck to see fonts and sizes that now differ between the parts.',
      'Save the merged deck under a new name and keep the source files until you are done.',
    ],
    related: [
      'split-powerpoint-presentation',
      'make-powerpoint-look-professional',
      'convert-4-3-to-16-9-powerpoint',
    ],
  },
  {
    slug: 'split-powerpoint-presentation',
    lang: 'en',
    group: 'file',
    title: 'How to split a PowerPoint into separate files',
    description:
      'Split a PowerPoint into several files by slide ranges, by sections or one file per slide. Design and notes are kept. Free, in your browser, no sign-up.',
    tool: 'split',
    cta: 'Split my deck',
    answer:
      'Open the Split tool, drop your .pptx file and choose how to cut it: every few slides, by ranges you type, by sections or one file per slide. Each new file keeps the design, pictures and speaker notes of its slides.',
    why: [
      'Doing it by hand means saving several copies and deleting slides from each, which is slow and easy to get wrong. Unused layouts and pictures also stay in every copy, so each file is larger than it needs to be.',
      'The Split tool leaves out the layouts and pictures that a file’s slides do not use, so the parts stay small.',
      'Splitting is useful when one deck serves several audiences, when a file is too large to email, or when different people own different chapters. It is also a quick way to hand a colleague only their part without sending the rest.',
    ],
    steps: [
      'Open the Split tool and drop your .pptx file.',
      'Choose a way to split: every N slides, ranges such as 1-5, 6-12, sections, or one file per slide.',
      'Press Split and check the list of files, with the slides each one holds.',
      'Download. One file comes as a .pptx; several files come together in one ZIP.',
      'Open one of the files in PowerPoint to confirm the design is intact.',
    ],
    problems: [
      {
        problem: 'The section option is missing.',
        fix: 'Your deck has no sections. Add them in PowerPoint first, or split by ranges instead.',
      },
      {
        problem: 'A slide refers to another slide.',
        fix: 'Links between slides that end up in different files will not work. Keep linked slides in the same part.',
      },
      {
        problem: 'The files are still large.',
        fix: 'Run Compress on the parts that hold big pictures.',
      },
      {
        problem: 'You need the parts back together later.',
        fix: 'Use the Merge tool; it keeps each part’s design.',
      },
    ],
    faq: [
      {
        q: 'Do the new files keep the design?',
        a: 'Yes. Each file keeps its slides’ layouts, theme, pictures and speaker notes.',
      },
      {
        q: 'Can I split by sections?',
        a: 'Yes, if your deck has sections. Each section becomes its own file, named after the section.',
      },
      {
        q: 'How do I get the files?',
        a: 'One file downloads as a .pptx. Several files download together as one ZIP.',
      },
    ],
    check: [
      'Open each part and check that the first slide shows the right content.',
      'Check that speaker notes arrived with their slides.',
      'Name the files so they sort in order, for example by adding 01, 02 and 03 to the start.',
      'If the parts will be sent to different people, run Clean file on each to remove notes or comments meant only for you.',
    ],
    related: ['merge-ppt-files', 'compress-pptx-file', 'extract-images-from-pptx'],
  },
  {
    slug: 'extract-images-from-pptx',
    lang: 'en',
    group: 'file',
    title: 'How to extract images, text and notes from a PowerPoint',
    description:
      'Save every picture from a PowerPoint at full quality, plus the slide text and speaker notes. Free, in your browser, no sign-up and no watermark.',
    tool: 'extract',
    cta: 'Extract from my deck',
    answer:
      'Open the Extract tool, drop your .pptx file and download the pictures, which are saved exactly as they are stored in the deck. The same tool also gives you the slide text and the speaker notes.',
    why: [
      'Saving a picture with a right click only works one at a time, and screenshots lose quality. A .pptx file is a ZIP archive, so you can also rename it to .zip and open the media folder yourself, but the file names there do not tell you which slide a picture belongs to.',
      'The Extract tool names each picture by its slide, for example slide-03-image-1.png, so you can find it again.',
      'Extracting is also the quickest way to audit a deck. You can see how many pictures it holds, which are very large and which are repeated, and decide whether the deck needs Compress before you send it.',
    ],
    steps: [
      'Open the Extract tool and drop your .pptx file.',
      'Tick what you want: Images, Slide text and Speaker notes.',
      'For text, choose Markdown, plain text, CSV or JSON.',
      'Press Extract and look at the list of what was found.',
      'Download the ZIP. Images are in their original format and quality.',
    ],
    problems: [
      {
        problem: 'Some pictures are missing.',
        fix: 'Shapes drawn in PowerPoint, such as icons made of lines, are shapes and not pictures, so they are not saved as image files.',
      },
      {
        problem: 'The same picture appears on many slides.',
        fix: 'A picture used on several slides is saved once, so you get one file.',
      },
      {
        problem: 'The text is out of order.',
        fix: 'Each slide’s title comes first, then the rest from top to bottom and left to right. Check tables in the CSV output.',
      },
      {
        problem: 'You need editable text from a scanned deck.',
        fix: 'Text that is part of a picture is not text. It needs OCR, which this tool does not do.',
      },
    ],
    faq: [
      {
        q: 'Are images saved at full quality?',
        a: 'Yes. They are saved exactly as they are stored in the deck, not re-compressed.',
      },
      {
        q: 'Which text formats can I choose?',
        a: 'Markdown, plain text, CSV for spreadsheets, and JSON for developers.',
      },
      {
        q: 'Is it free?',
        a: 'Yes. Extract is free, with no sign-up and no watermark.',
      },
    ],
    check: [
      'Open a few of the saved pictures to confirm they are the size and format you expected.',
      'Remember that a logo used on every slide is saved once, not fifty times.',
      'If you plan to reuse pictures elsewhere, check that you have the right to use them. A picture in a deck is not automatically free to reuse.',
      'Use the slide-numbered names to match each picture back to its slide.',
    ],
    related: ['compress-pptx-file', 'split-powerpoint-presentation', 'pdf-to-powerpoint'],
  },
  {
    slug: 'pdf-to-powerpoint',
    lang: 'en',
    group: 'file',
    title: 'How to convert PDF to PowerPoint online for free',
    description:
      'Turn every page of a PDF into a PowerPoint slide in your browser. Pages look exactly like the PDF and the page text goes into the speaker notes. Free, no sign-up.',
    tool: 'pdf-to-ppt',
    cta: 'Convert my PDF',
    answer:
      'Open the PDF to PPT tool, drop your PDF and download a .pptx with one slide per page. Each page is a sharp picture, so it looks exactly like the PDF, and the page text is placed in the speaker notes.',
    why: [
      'Picture mode is the safest way to get a PDF into a presentation without the layout falling apart, which often happens when text is rebuilt from a PDF. The trade-off is that the text on the slide is part of the picture, so you cannot edit it on the slide.',
      'Editable slides from a PDF would need text recognition, which is planned for later. For now the text is in the notes, ready to copy.',
      'This is a good fit for pages you only need to show, such as a report, a form or a printed design. If you need to rewrite the content, plan to retype it, or keep the PDF as the source and use the notes as a starting point.',
    ],
    steps: [
      'Open the PDF to PPT tool and drop your PDF.',
      'Press Convert and wait while the pages are drawn. A longer PDF takes longer.',
      'Check the result: one slide per page, in the same order.',
      'Download the .pptx and open it in PowerPoint.',
      'To change wording, copy the text from the speaker notes into a new text box.',
    ],
    problems: [
      {
        problem: 'The PDF has more than 300 pages.',
        fix: 'Split the PDF into parts first. The limit is 300 pages (100 on phones and other devices with little memory).',
      },
      {
        problem: 'The PDF is password protected.',
        fix: 'Save a copy without the password first, then convert that copy.',
      },
      {
        problem: 'The slide size is not what you wanted.',
        fix: 'Slide size and picture quality are choices under More options in the tool. Set them before you convert.',
      },
      {
        problem: 'You need to edit the text on the slide.',
        fix: 'Copy it from the notes, or retype it over the picture and hide the picture text.',
      },
    ],
    faq: [
      {
        q: 'Is the text on the slides editable?',
        a: 'No. Each page becomes a picture on its slide. The page text is in the speaker notes.',
      },
      {
        q: 'Is my PDF uploaded?',
        a: 'No. The conversion runs in your browser, so the file stays on your device.',
      },
      {
        q: 'How many pages can I convert?',
        a: 'Up to 300 pages per PDF, or 100 on phones and other devices with little memory.',
      },
    ],
    check: [
      'Scroll through every slide and compare it with the PDF page for page order.',
      'Open the speaker notes of a few slides to confirm the page text is there.',
      'Check the picture quality on pages with small text. If it looks soft, convert again with a higher quality setting.',
      'Run Compress afterwards if the deck is larger than you need.',
    ],
    related: ['extract-images-from-pptx', 'compress-pptx-file', 'merge-ppt-files'],
  },
  {
    slug: 'remove-metadata-from-powerpoint',
    lang: 'en',
    group: 'file',
    title: 'How to remove metadata, comments and hidden slides from PowerPoint',
    description:
      'Remove comments, author details, speaker notes, hidden slides and macros from a PowerPoint before you share it. Free, in your browser, with a check against the original.',
    tool: 'clean-file',
    cta: 'Clean my deck',
    answer:
      'Open the Clean file tool, drop your .pptx, tick what you want removed and download the clean copy. It can remove speaker notes, comments, author and company details, hidden slides and macros, and your slides keep looking the same.',
    why: [
      'A deck carries more than what you see on the slides. It can hold the author name, company, comments from reviewers, speaker notes, hidden slides and a saved preview picture. Before a deck goes to a client or is posted online, it is worth deciding what should travel with it.',
      'PowerPoint has its own Inspect Document command under File and Info, which does a similar job. The Clean file tool does it in your browser and checks each slide against the original.',
      'Cleaning is quick, so it is worth making a habit before every external send. It also helps decks that grew by being edited for years, because unused layouts and pictures are removed at the same time.',
    ],
    steps: [
      'Open the Clean file tool and drop your .pptx file.',
      'Tick the items to remove: speaker notes, comments, author and company details, custom properties, saved preview picture, hidden slides, hyperlinks, macros.',
      'Press Clean. Unused layouts, pictures and leftovers that nothing uses are always removed.',
      'Read the report, then download the clean copy.',
      'Open it in PowerPoint and check File and Info to see the details that are left.',
    ],
    problems: [
      {
        problem: 'You removed hyperlinks but needed some.',
        fix: 'Links are only removed if you tick that box. Run it again with the box unticked.',
      },
      {
        problem: 'The deck is a .pptm file with macros.',
        fix: 'With Macros and ActiveX controls ticked, the macros are removed and you get a normal .pptx file.',
      },
      {
        problem: 'Hidden slides are still wanted.',
        fix: 'Leave the hidden slides option unticked, or unhide them in PowerPoint first.',
      },
      {
        problem: 'Text that mentions your name remains.',
        fix: 'Metadata cleaning does not read slide text. Search the slides for names before you share.',
      },
    ],
    faq: [
      {
        q: 'Will my slides look different?',
        a: 'No. Every slide keeps its text, pictures and design, and each slide is checked against the original before you can download.',
      },
      {
        q: 'Is the original changed?',
        a: 'No. You get a new file and your original stays as it was.',
      },
      {
        q: 'Is my file uploaded?',
        a: 'No. Clean file runs in your browser, so the file stays on your device.',
      },
    ],
    check: [
      'Open File and Info in PowerPoint and check that the author and company fields are empty.',
      'Search the slides for names, client names and internal notes. Metadata cleaning does not touch what is written on the slides.',
      'If you unticked hidden slides, scroll the slide sorter to confirm what you meant to keep is still there.',
      'Send the cleaned copy and keep the original in a safe place.',
    ],
    related: [
      'compress-pptx-file',
      'reduce-powerpoint-file-size',
      'check-powerpoint-quality-before-sharing',
    ],
  },
  {
    slug: 'powerpoint-to-markdown',
    lang: 'en',
    group: 'file',
    title: 'How to convert a PowerPoint to Markdown',
    description:
      'Turn a PowerPoint into a Markdown file with headings, bullets, tables, notes and pictures. Free, in your browser, no sign-up, and your file never leaves your device.',
    tool: 'ppt-to-markdown',
    cta: 'Convert my deck to Markdown',
    answer:
      'Open the PPT to Markdown tool, drop your .pptx file and press Convert. You get a .md file, or a ZIP with the .md and an images folder when the deck has pictures.',
    why: [
      'Markdown is plain text, so it works in Git, wikis, note apps, documentation sites and AI tools, which cannot read a .pptx file directly.',
      'Each slide title becomes a heading, bullets keep their levels, numbered lists stay numbered, and bold, italic and links are kept. Tables become Markdown tables and speaker notes become a quote under the slide.',
      'Everything is read on your device. The deck is not uploaded, so confidential slides stay private, and your original file is never changed. Speaker notes and hidden slides are your choice, so you can leave out anything you do not want to publish.',
    ],
    steps: [
      'Open the PPT to Markdown tool and drop your .pptx file.',
      'Press Convert to Markdown. Under More options you can turn slide numbers, speaker notes, hidden slides and pictures on or off.',
      'Download the file. With pictures it is a ZIP: unzip it and keep the .md next to its images folder.',
      'Open Details to see anything that could not be shown, such as merged table cells.',
    ],
    problems: [
      {
        problem: 'A table cell is empty where the slide had merged cells.',
        fix: 'Markdown tables cannot merge cells. The text is shown once and the cells it covered are empty. Details lists each one.',
      },
      {
        problem: 'A chart is only a note and a table.',
        fix: 'Charts cannot be drawn in Markdown, so the data behind the chart is written as a table.',
      },
      {
        problem: 'The order of text on a busy slide is not what you expect.',
        fix: 'The title comes first, then the rest from top to bottom and left to right. Slides with several columns can interleave, so check them.',
      },
      {
        problem: 'Some text looks different from the slide.',
        fix: 'Markdown has no fonts, colours or positions, so only the structure is kept: headings, lists, emphasis, links and tables. Characters such as asterisks and underscores in your text are escaped so they do not turn into formatting.',
      },
    ],
    faq: [
      {
        q: 'Are the pictures kept?',
        a: 'Yes. They are saved in an images folder with names like slide-03-image-1.png and linked with their alt text.',
      },
      {
        q: 'Is it free?',
        a: 'Yes. PPT to Markdown is free, with no sign-up and no watermark, and your file is converted in your browser.',
      },
      {
        q: 'Does it work with SmartArt and text in groups?',
        a: 'Text inside groups is read in order. SmartArt text is listed as bullets, without its layout, and Details says so.',
      },
    ],
    check: [
      'Open the .md file and look at the first few slides.',
      'Check any slide with a table, a chart or several columns.',
      'Keep the images folder next to the .md so the picture links work.',
    ],
    related: ['extract-images-from-pptx', 'powerpoint-tables-to-excel', 'add-logo-to-powerpoint'],
  },
  {
    slug: 'powerpoint-tables-to-excel',
    lang: 'en',
    group: 'file',
    title: 'How to get PowerPoint tables into Excel',
    description:
      'Save every table in a PowerPoint as a sheet in an Excel file, with real numbers and merged cells kept. Free, in your browser, no sign-up and no watermark.',
    tool: 'tables-to-excel',
    cta: 'Convert my tables to Excel',
    answer:
      'Open the Tables to Excel tool, drop your .pptx file and press Convert. Every table becomes a sheet in one .xlsx file, named like Slide 3 Table 1.',
    why: [
      'Copying a table out of PowerPoint one at a time is slow, and pasted numbers often arrive as text that Excel cannot add up.',
      'This tool reads every table in the deck, stores numbers, percentages and amounts as real numbers, keeps merged cells, makes the first row bold and sets sensible column widths.',
      'Everything is read on your device, so the tables in a confidential deck are not uploaded anywhere, and your original file is never changed. Chart data is optional, because many people only want the tables.',
      'The first row of each table is treated as its header: it is bold and stays in view when you scroll. Column widths follow the longest text in each column, so the sheets are readable as soon as you open them. If a deck has many tables, the sheet names tell you the slide and the order of each one.',
    ],
    steps: [
      'Open the Tables to Excel tool and drop your .pptx file.',
      'Press Convert tables to Excel. Under More options you can add the data behind charts as extra sheets.',
      'Open Details to see every sheet with its number of rows and columns and any merged ranges.',
      'Download the .xlsx file and open it in Excel, Google Sheets or LibreOffice.',
    ],
    problems: [
      {
        problem: 'A code such as 007 lost its zeros.',
        fix: 'It does not. Codes with leading zeros, phone numbers and text such as Q3 are kept as text on purpose.',
      },
      {
        problem: 'The deck has no tables.',
        fix: 'You are told so and no file is made. A table that is a picture cannot be read.',
      },
      {
        problem: 'A number shows as text with a green corner.',
        fix: 'Only cells that are clearly numbers are stored as numbers. A value written as 1.234,5 or 2.5M is kept as text because it can mean different things in different places.',
      },
    ],
    faq: [
      {
        q: 'Are percentages real percentages?',
        a: 'Yes. A cell such as 12.5% is stored as a number and shown as a percentage, so you can calculate with it.',
      },
      {
        q: 'Is it free?',
        a: 'Yes. Tables to Excel is free, with no sign-up and no watermark, and your file stays in your browser.',
      },
      {
        q: 'Does it read tables that are pictures?',
        a: 'No. A table pasted as a picture is not data in the file, so it cannot be read. Insert it again as a real table to use this tool.',
      },
    ],
    check: [
      'Open the first sheet and click a number cell to see that it is a number.',
      'Check that merged headers look as they did on the slide.',
      'Use the sheet names to find the slide a table came from.',
    ],
    related: ['powerpoint-to-markdown', 'extract-images-from-pptx', 'add-logo-to-powerpoint'],
  },
  {
    slug: 'add-logo-to-powerpoint',
    lang: 'en',
    group: 'file',
    title: 'How to add a logo or watermark to every PowerPoint slide',
    description:
      'Put your logo or a DRAFT or CONFIDENTIAL watermark on every slide, clear of your content. Free, in your browser, no sign-up, and your file never leaves your device.',
    tool: 'add-logo-watermark',
    cta: 'Add a logo to my deck',
    answer:
      'Open the Add logo or watermark tool, drop your deck, choose your logo or type the watermark text and press the button. You download a new deck with the mark on every slide.',
    why: [
      'Adding a logo by hand means pasting it on each slide and keeping the place and size the same. Putting it on the master does not show on layouts that hide master shapes.',
      'This tool places the mark on each slide by default, so it shows everywhere, and it keeps clear of your text and pictures by using the next free corner when the chosen place is taken.',
      'Your deck and your logo are combined on your device and never uploaded. Your original file is never changed, and the result is checked against it before you download, so only the logo or watermark is added.',
      'Size and opacity matter. A logo is 12 percent of the slide width by default and fully solid, a text watermark is faint so the slide stays readable, and both can be changed before you press the button.',
    ],
    steps: [
      'Open the Add logo or watermark tool and drop your deck.',
      'Choose your logo, or switch to Watermark text and type the words.',
      'Press Add logo. Under More options pick the place, size, opacity, margin and which slides.',
      'Download the branded deck and look at a few slides.',
    ],
    problems: [
      {
        problem: 'The logo is in a different corner on a few slides.',
        fix: 'Those slides had content in the chosen place, so the next free corner was used. Details lists each one. Your own content is never moved.',
      },
      {
        problem: 'The logo has a white box around it.',
        fix: 'Use a PNG or SVG with a see-through background.',
      },
      {
        problem: 'The watermark text is hard to read or too strong.',
        fix: 'Open More options and lower the opacity or the size. A watermark in the centre is faint by default so the slide stays readable.',
      },
    ],
    faq: [
      {
        q: 'Can I still edit the logo in PowerPoint?',
        a: 'Yes. It is an ordinary picture with alt text. A text watermark is an ordinary text box in the theme font.',
      },
      {
        q: 'Is it free?',
        a: 'Yes. Add logo or watermark is free, with no sign-up, and your file and logo stay in your browser.',
      },
      {
        q: 'Can I add it to only some slides?',
        a: 'Yes. Under More options choose all slides, all except the first, or type a range such as 2-5, 8.',
      },
    ],
    check: [
      'Look at the first slide, a busy slide and the last slide.',
      'Check that the logo is readable on dark and light slides.',
      'Read the Details list for slides where it moved or was skipped.',
    ],
    related: ['powerpoint-to-markdown', 'compress-pptx-file', 'extract-images-from-pptx'],
  },
];
