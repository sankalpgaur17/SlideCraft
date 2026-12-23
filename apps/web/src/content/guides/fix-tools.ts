import type { Guide } from './types';

export const FIX_GUIDES: readonly Guide[] = [
  {
    slug: 'fix-fonts-in-powerpoint',
    lang: 'en',
    group: 'fix',
    title: 'How to change all fonts in PowerPoint',
    description:
      'Make every slide use one heading font and one body font. Fix mixed fonts in a PowerPoint in one pass, with code and symbol fonts kept. Runs in your browser, no sign-up.',
    tool: 'fix-fonts',
    cta: 'Fix fonts in my deck',
    answer:
      'Drop your deck into the Fix fonts tool, check the heading font and body font it picks from your deck, and download the fixed copy. Headings get one font and body text gets one font, set through the deck’s theme, so new text follows too.',
    why: [
      'Mixed fonts usually come from pasting slides between decks. Each pasted slide brings its own font names along, and after a few rounds one deck can hold six or seven fonts that nobody chose.',
      'Fixing it by hand with Replace Fonts in PowerPoint works for one font at a time. The Fix fonts tool looks at the whole deck, and it leaves code fonts, symbol fonts and icon fonts alone on purpose.',
    ],
    steps: [
      'Open the Fix fonts tool and drop your .pptx file.',
      'Read the heading font and body font the tool picked from your deck. Change either under More options if you want a different pair.',
      'Press Fix fonts and wait a few seconds.',
      'Look at Details. It lists what changed, what was kept on purpose and what is left for you to look at.',
      'Download the fixed deck and open it in PowerPoint to check a few slides.',
    ],
    problems: [
      {
        problem: 'Some text stays in an odd font.',
        fix: 'Code, symbol and icon fonts, WordArt and fields are kept on purpose. Text it could not place safely is listed under Left for review.',
      },
      {
        problem: 'Headings now wrap onto a second line.',
        fix: 'A wider font can make a heading wrap. The tool checks the fit and keeps the old font for text that would not fit, then lists it.',
      },
      {
        problem: 'A font is missing on the computer you present from.',
        fix: 'Pick a font the machine has, or use PowerPoint’s option to embed fonts when you save.',
      },
      {
        problem: 'Hindi or Arabic text looks wrong.',
        fix: 'Text in other scripts gets a font that suits that script. Check the choice before fixing, and change it if needed.',
      },
    ],
    faq: [
      {
        q: 'Which fonts does it change?',
        a: 'Headings get one heading font and body text gets one body font, set through the deck’s theme. Code, symbol and icon fonts, WordArt and fields are kept.',
      },
      {
        q: 'Will my deck still be editable?',
        a: 'Yes. You get a normal .pptx file, and your original is never changed.',
      },
      {
        q: 'Does it work with Hindi and other languages?',
        a: 'Yes. Text in other scripts gets a suitable font for that script, which you can change before fixing.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Fix fonts is free, with no sign-up. A Premium or Max pass adds an AI check on top of the rules.',
      },
    ],
    check: [
      'Look at the slides with the most text, because wider or narrower fonts change line breaks.',
      'Check headings that were on one line before. They should still be on one line.',
      'Check slides in other scripts, such as Hindi, to see that the font suits the script.',
      'If you present from another computer, check that it has the fonts used.',
    ],
    related: [
      'uneven-text-sizes-in-powerpoint',
      'make-powerpoint-look-professional',
      'fix-canva-powerpoint-export',
    ],
  },
  {
    slug: 'uneven-text-sizes-in-powerpoint',
    lang: 'en',
    group: 'fix',
    title: 'PowerPoint different font sizes? How to make them even',
    description:
      'Give every slide the same title and body sizes and nothing too small to read. How to fix uneven font sizes in PowerPoint, with text kept inside its boxes.',
    tool: 'font-sizes',
    cta: 'Fix font sizes',
    answer:
      'Run the deck through the Font sizes tool: it gives titles, subtitles, body text and captions one size each across every slide. By default titles are 32 pt, body text is 20 pt and nothing is below 12 pt, and you can change those numbers.',
    why: [
      'Sizes drift when slides come from several people or several decks. One slide has a 28 pt title, the next 34 pt, and the body text shrinks slide by slide because someone made it fit.',
      'PowerPoint can set sizes on the slide master, but text that was sized by hand ignores the master. The tool works on the text itself and looks at the role each text plays.',
    ],
    steps: [
      'Open the Font sizes tool and drop your .pptx file.',
      'Check the sizes under More options, or keep the defaults: titles 32 pt, body 20 pt, nothing under 12 pt.',
      'Press Fix font sizes.',
      'Open Details. Text that could not grow without overflowing or covering other text keeps its size and is listed under Left for review.',
      'Download the deck and look at the slides with the most text.',
    ],
    problems: [
      {
        problem: 'A big number such as 42% stayed large.',
        fix: 'Large display text is kept on purpose, because it is a design choice.',
      },
      {
        problem: 'Table text did not change much.',
        fix: 'Tables keep their sizes and only get the smallest size, so they keep fitting their cells.',
      },
      {
        problem: 'A text box is still smaller than the rest.',
        fix: 'Text only grows as far as its box allows, and a one-line heading stays on one line. Resize the box in PowerPoint, then run the tool again.',
      },
      {
        problem: 'The tool did not know what a text box is.',
        fix: 'Title and subtitle placeholders decide first; for other boxes it looks at size, position, length and weight. If it cannot place the text, it is left and listed.',
      },
    ],
    faq: [
      {
        q: 'Will text overflow its box?',
        a: 'No. Text only grows as far as its box allows. Text that cannot grow without overflowing or covering other text keeps its size and is listed.',
      },
      {
        q: 'Can I choose my own sizes?',
        a: 'Yes. The sizes for titles, body text and the smallest size are under More options.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Font sizes is free, with no sign-up. A Premium or Max pass adds an AI check on top of the rules.',
      },
    ],
    check: [
      'Flip through the slides quickly. Titles should now sit at the same size and body text should look even.',
      'Look at slides that had very small text before. They should now be readable from the back of a room.',
      'Check the list under Left for review and fix those boxes by hand if they matter.',
      'If a deck is going to a projector, check one slide on the real screen.',
    ],
    related: [
      'fix-fonts-in-powerpoint',
      'fix-text-overflowing-boxes-in-powerpoint',
      'make-powerpoint-look-professional',
    ],
  },
  {
    slug: 'fix-text-overflowing-boxes-in-powerpoint',
    lang: 'en',
    group: 'fix',
    title: 'Text overflowing in PowerPoint: how to fix it',
    description:
      'Text running outside its box or over other text on a PowerPoint slide: how to find it and fix it by shortening the words, with every change listed and numbers kept exactly.',
    tool: 'tighten-text',
    cta: 'Shorten my slide text',
    answer:
      'Find the slides where text spills out of its box, then shorten the wording so it fits at a readable size. The Tighten text tool makes wordy paragraphs about a third shorter, lists every change and lets you leave out any you do not want.',
    why: [
      'Overflow happens when a box is too small for its text, or when a font change makes the same words wider. Shrinking the font until it fits makes text too small to read from the back of a room, so shorter words are often the better fix.',
      'The Quality scan is free and points at crowded slides and text that overlaps other shapes, so start there. Then decide per slide: shorten, enlarge the box or split the slide.',
    ],
    steps: [
      'Run the free Quality scan on your deck and note the slides it lists as crowded or overlapping.',
      'Open the Tighten text tool and drop the deck.',
      'Press Tighten text. Body paragraphs of 8 words or more are rewritten shorter; titles, footers, tables and code are kept as they are.',
      'Open Details and look at each change before and after. Untick any you do not want, then update the download.',
      'Download the deck and check the slides that overflowed.',
    ],
    problems: [
      {
        problem: 'A heading is too long for one line.',
        fix: 'Titles are not rewritten by this tool. Shorten the heading by hand, or use a shorter wording in the title box.',
      },
      {
        problem: 'A number or a name changed.',
        fix: 'It cannot. Numbers, dates, amounts, percentages, names and web addresses are checked, and a rewrite that changes one is refused and listed.',
      },
      {
        problem: 'The text still does not fit.',
        fix: 'Run it again at a stronger level under More options, or split the slide in two.',
      },
      {
        problem: 'Two boxes overlap each other.',
        fix: 'That is a layout problem, not a wording problem. The Alignment and spacing tool lists overlapping boxes for you to decide.',
      },
    ],
    faq: [
      {
        q: 'Is my file uploaded?',
        a: 'No. Your file stays on your device. Only the slide text the tool works on is sent to our AI to write the suggestions. We do not store it, but the free AI models we use first may keep what they receive.',
      },
      {
        q: 'Can I check the changes first?',
        a: 'Yes. Details shows each change before and after, and you can untick any you do not want.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Tighten text comes with a Premium pass. The Quality scan is free.',
      },
    ],
    check: [
      'Open each slide that was flagged and check that no text touches the edge of its box.',
      'Read the shortened text aloud. If it sounds clipped, untick the change and keep your wording.',
      'Check that headings and titles still make sense, because they were not rewritten.',
      'Run the Quality scan again to see whether the overflow findings are gone.',
    ],
    related: [
      'make-powerpoint-text-shorter',
      'uneven-text-sizes-in-powerpoint',
      'check-powerpoint-quality-before-sharing',
    ],
  },
  {
    slug: 'fix-stretched-images-in-powerpoint',
    lang: 'en',
    group: 'fix',
    title: 'PowerPoint images stretched? How to fix them',
    description:
      'Fix squashed or stretched pictures in a PowerPoint without cropping them: each picture gets its real proportions back, and blurry ones are listed. Runs in your browser.',
    tool: 'stretched-images',
    cta: 'Fix stretched images',
    answer:
      'Drop your deck into the Stretched images tool. Each squashed or stretched picture is fitted inside its current box at its real proportions and centred, so it never grows past where it was and your crops are kept.',
    why: [
      'Pictures get stretched when someone drags a side handle instead of a corner handle, or when a slide is moved between decks of different shapes. In PowerPoint you can fix one picture by hand by resetting its size, but a deck with dozens of logos and photos takes a long time.',
      'The tool also lists pictures that look blurry at the size they are shown, which means fewer than 96 pixels per inch. It does not change those; it only points them out so you can replace them.',
      'Check logos first. A logo that has been stretched is the most visible kind of mistake, and it is easy to miss on a slide you have seen many times.',
    ],
    steps: [
      'Open the Stretched images tool and drop your .pptx file.',
      'Press Fix stretched images.',
      'Open Details to see which pictures were restored and which were left for review.',
      'Check the blurry list. Replace those pictures with larger ones if you can.',
      'Download the deck and look at the slides with the most pictures.',
    ],
    problems: [
      {
        problem: 'A thin band or texture was not changed.',
        fix: 'Pictures stretched a lot, like a band or a texture, are probably meant that way. They are left alone and listed for review.',
      },
      {
        problem: 'A picture now has empty space around it.',
        fix: 'It is fitted inside its box at its real proportions. Resize the box in PowerPoint if you want the picture bigger.',
      },
      {
        problem: 'Tiled pictures did not change.',
        fix: 'Tiled pictures are kept as they are.',
      },
      {
        problem: 'A picture is still blurry.',
        fix: 'The tool cannot add detail. Replace it with a higher resolution file.',
      },
    ],
    faq: [
      {
        q: 'Are my pictures cropped?',
        a: 'No. A picture is fitted inside its current box, and crops you made are kept.',
      },
      {
        q: 'What if the stretch was on purpose?',
        a: 'Pictures stretched a lot are left alone and listed for review.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Stretched images comes with a Premium pass. The file tools and the Quality scan are free.',
      },
    ],
    check: [
      'Look at faces and round logos. If they look oval, they were stretched.',
      'Check pictures that now have empty space around them, and resize the box if you want them larger.',
      'Replace the pictures listed as blurry with larger versions.',
      'Run the Quality scan to check for pictures that are far larger than they need to be.',
    ],
    related: [
      'convert-4-3-to-16-9-powerpoint',
      'compress-pptx-file',
      'make-powerpoint-look-professional',
    ],
  },
  {
    slug: 'add-slide-numbers-in-powerpoint',
    lang: 'en',
    group: 'fix',
    title: 'How to add slide numbers in PowerPoint',
    description:
      'Add slide numbers, footer text and the date to every slide of a PowerPoint using your own layouts, with title slides skipped. Runs in your browser, no sign-up.',
    tool: 'slide-numbers-and-footer',
    cta: 'Add slide numbers',
    answer:
      'Open the Slide numbers and footer tool, choose Add for slide numbers, and download the deck. Numbers go where each slide’s layout puts them, and title slides are skipped by default.',
    why: [
      'PowerPoint can add numbers from Insert, then Header and Footer, but a deck built from copied slides often has layouts without a number spot, or numbers that only some slides have. Then you end up fixing it slide by slide.',
      'The tool uses your layouts. If a layout has no number position, the master’s position is used and the report says so.',
      'Numbers matter most in long decks that will be discussed in a meeting, because people can say “go back to slide 14” and everyone lands in the same place.',
    ],
    steps: [
      'Open the Slide numbers and footer tool and drop your .pptx file.',
      'For slide numbers, footer text and the date, choose Add, Remove or Leave as is.',
      'Type your footer text if you want one. Under More options, you can untick Skip title slides to number them too.',
      'Press Update slides.',
      'Download the deck and check the first few slides and the last.',
    ],
    problems: [
      {
        problem: 'The number appears in a strange place.',
        fix: 'It follows the layout. If the layout has no number spot, the master’s spot is used. Change the layout in PowerPoint’s slide master view.',
      },
      {
        problem: 'The title slide has no number.',
        fix: 'That is the default. Untick Skip title slides under More options.',
      },
      {
        problem: 'Numbers overlap other text.',
        fix: 'Numbers sit where the layout puts them and your own text is not moved. Move that text up a little, or change the number spot in PowerPoint’s slide master view.',
      },
      {
        problem: 'You want to remove the numbers.',
        fix: 'Choose Remove for slide numbers and run the tool again.',
      },
    ],
    faq: [
      {
        q: 'Where do the numbers go?',
        a: 'Where each slide’s layout puts its slide number, footer and date. If a layout has none, the master’s position is used and the report says so.',
      },
      {
        q: 'Are title slides numbered?',
        a: 'Not by default. Skip title slides is ticked. Untick it under More options to number them too.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Slide numbers and footer is free, with no sign-up. A Premium or Max pass adds an AI check on top of the rules.',
      },
    ],
    check: [
      'Check the first, middle and last slides for the number and the footer text.',
      'Check slides with a full-bleed picture, where a number can be hard to see.',
      'If your deck has a section divider or closing slide, decide whether it should be numbered.',
      'Print one slide to see the footer at real size.',
    ],
    related: [
      'make-powerpoint-look-professional',
      'merge-ppt-files',
      'convert-4-3-to-16-9-powerpoint',
    ],
  },
  {
    slug: 'align-shapes-in-powerpoint',
    lang: 'en',
    group: 'fix',
    title: 'How to align shapes and even out spacing in PowerPoint',
    description:
      'Align shapes in PowerPoint on every slide at once: nearly lined-up edges snap together and gaps in rows and columns are evened out, with every move listed.',
    tool: 'alignment-and-spacing',
    cta: 'Align my slides',
    answer:
      'To align shapes in PowerPoint on every slide at once, drop your deck into the Alignment and spacing tool. Edges that almost line up are snapped together, and the gaps between boxes in rows and columns are evened out.',
    why: [
      'Slides built by hand drift by a few points. A card sits slightly lower than its neighbours, a gap is wider on one side, and the eye notices even when nobody can say why. PowerPoint has Align and Distribute commands under Arrange, but you must select shapes slide by slide.',
      'The tool only moves shapes whose edges are within a small snap distance of each other, and middle boxes in an evenly spaced row or column. Everything else stays where you put it, so deliberate layouts are not disturbed.',
    ],
    steps: [
      'Open the Alignment and spacing tool and drop your .pptx file.',
      'Press Fix alignment.',
      'Read Details. It lists which shapes moved and by how much, and what was left for review.',
      'Check the slides with the most boxes, such as card layouts and tables of shapes.',
      'Download the deck and keep the original until you are happy.',
    ],
    check: [
      'Look at rows of cards and icons. Their tops and gaps should now match.',
      'Check shapes with connectors. Straight connectors follow a moved box, but bent connectors are listed for you to check.',
      'Check text boxes that sit near each other, to be sure nothing now overlaps.',
      'Run the Quality scan to see whether overlapping or off-slide shapes remain.',
    ],
    problems: [
      {
        problem: 'A shape did not move.',
        fix: 'Rotated, locked and grouped shapes stay where they are, and so do shapes whose edges are far from any neighbour.',
      },
      {
        problem: 'A bent connector looks wrong after a move.',
        fix: 'Bent connectors are not re-routed. They are listed so you can adjust them by hand.',
      },
      {
        problem: 'Two boxes overlap.',
        fix: 'Overlaps are listed for you to decide. A change that would make text overflow or cover other text is never made.',
      },
      {
        problem: 'You want a different layout, not a tidier one.',
        fix: 'This tool tidies what you built. To restructure a slide, try the Infographics tool or rebuild it by hand.',
      },
    ],
    faq: [
      {
        q: 'Which shapes move?',
        a: 'Only shapes whose edges are within the snap distance of each other, and middle boxes in an evenly spaced row or column. Rotated, locked and grouped shapes stay where they are.',
      },
      {
        q: 'Do connectors follow?',
        a: 'Straight connectors attached to a moved box follow it. Bent connectors are listed for review.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Alignment and spacing is free, with no sign-up. A Premium or Max pass adds an AI check on top of the rules.',
      },
    ],
    related: [
      'make-powerpoint-look-professional',
      'uneven-text-sizes-in-powerpoint',
      'check-powerpoint-quality-before-sharing',
    ],
  },
  {
    slug: 'convert-4-3-to-16-9-powerpoint',
    lang: 'en',
    group: 'fix',
    title: 'How to convert PowerPoint from 4:3 to 16:9',
    description:
      'Change a PowerPoint from 4:3 to widescreen 16:9, or back, without squashed pictures: layouts are refitted and shapes re-centred. Runs in your browser, no sign-up.',
    tool: '4-3-to-16-9',
    cta: 'Change slide size',
    answer:
      'Open the 4:3 to 16:9 tool and drop your deck. It picks the other shape for you, refits the layouts and master slides, and keeps pictures, charts, tables and logos at their proportions.',
    why: [
      'PowerPoint has a Slide Size command under Design, and it asks whether to maximise or ensure fit. Neither choice fixes every slide, and after the change pictures can look stretched or text can sit off-centre.',
      'The tool treats shapes by type. Title and text placeholders and full-width bars stretch to the new shape, while pictures and charts keep their proportions and are re-centred. A picture that fills a shape or the background is trimmed evenly at the edges instead of being stretched.',
      'Widescreen is the default in current versions of PowerPoint and on most screens, so a 4:3 deck shows black bars on a modern display. Changing shape also changes how much horizontal room each slide has, which is why checking wide content afterwards is worthwhile.',
    ],
    steps: [
      'Open the 4:3 to 16:9 tool and drop your .pptx file.',
      'Check the target: Widescreen 16:9 or Standard 4:3. The other shape from your deck is chosen for you.',
      'Press Change.',
      'Read Details. Anything that could end up off the slide is listed under Left for review.',
      'Download the deck and flip through the slides, especially those with wide content.',
    ],
    problems: [
      {
        problem: 'Going from 16:9 to 4:3 pushed content off the slide.',
        fix: 'Wide content can pass the edges. Those shapes are listed so you can move them.',
      },
      {
        problem: 'A background picture from the theme was not trimmed.',
        fix: 'It cannot be trimmed from the slide. It is listed so you can replace it.',
      },
      {
        problem: 'New slides still use the old shape.',
        fix: 'The layouts and masters are refitted as well, so new slides already have the new shape. If you still see the old one, check the slide size under Design in PowerPoint.',
      },
      {
        problem: 'Your deck is already 16:9.',
        fix: 'The tool then offers 4:3. A deck is only changed if you choose to change it.',
      },
    ],
    faq: [
      {
        q: 'Will my pictures get stretched?',
        a: 'No. Pictures, charts, tables and logos keep their proportions and are re-centred.',
      },
      {
        q: 'What happens to my layouts and master slides?',
        a: 'They are refitted too, so new slides you add later already have the new shape.',
      },
      {
        q: 'Do I need a pass?',
        a: 'The 4:3 to 16:9 tool is free, with no sign-up. A Premium or Max pass adds an AI check on top of the rules.',
      },
    ],
    check: [
      'Check slides with wide tables, charts and long titles, which are the first to be affected.',
      'Look at full-slide pictures and background pictures to see that nothing important was trimmed.',
      'Check that new slides you add use the new shape.',
      'If you present on an old projector, test the 4:3 version on it before the day.',
    ],
    related: [
      'fix-stretched-images-in-powerpoint',
      'merge-ppt-files',
      'make-powerpoint-look-professional',
    ],
  },
  {
    slug: 'fix-canva-powerpoint-export',
    lang: 'en',
    group: 'fix',
    title: 'Canva PPTX fonts wrong? Fix Canva and Google Slides exports',
    description:
      'Decks exported from Canva or Google Slides often have one text box per line, font names like Montserrat Bold and missing titles. Here is how to repair them.',
    tool: 'fix-canva-google-exports',
    cta: 'Fix my export',
    answer:
      'Drop the exported .pptx into the Fix Canva/Google exports tool. It merges lines back into proper text boxes, turns font names like Montserrat Bold into Montserrat with bold switched on, and gives slides real titles, keeping each repair only when the text looks exactly as before.',
    why: [
      'Exporters build slides from what they see, not from how a person would edit them. Canva and some other exporters place every line of text in its own box, which makes a paragraph hard to edit or reflow. The style can also end up in the font name, and PowerPoint falls back to another font if it does not have a font called Montserrat Bold.',
      'Titles are often plain text boxes, so PowerPoint’s outline view and screen readers do not see a slide title.',
    ],
    steps: [
      'Export your design as a .pptx from Canva or Google Slides.',
      'Open the Fix Canva/Google exports tool and drop the file.',
      'Press Fix export problems.',
      'Read Details. Repairs are kept only when the text looks the same; anything else is listed for you.',
      'Download the deck. Then run Fix fonts if you want the whole deck on one pair of fonts.',
    ],
    problems: [
      {
        problem: 'The text still sits in separate boxes.',
        fix: 'Boxes are merged only if they are drawn alike, have the same width, normal line spacing and are not animated or covered. Others are left and listed.',
      },
      {
        problem: 'A picture is split into tiles.',
        fix: 'Tiled pictures are listed. They are never cut or joined.',
      },
      {
        problem: 'The fonts in the deck are not on your computer.',
        fix: 'Install the font, or use Fix fonts to bring the deck onto fonts you have. Fonts not in the theme are handed to Fix fonts.',
      },
      {
        problem: 'Animations were lost.',
        fix: 'The tool does not remove animations. If some are missing, they may not have survived the export itself.',
      },
    ],
    faq: [
      {
        q: 'Why is my exported text one box per line?',
        a: 'Canva and some exporters place every line in its own text box. Lines with the same left edge and style are merged back into one box with paragraphs.',
      },
      {
        q: 'What is wrong with Montserrat Bold?',
        a: 'Exports often write the style into the font name, and PowerPoint then looks for a font by that exact name. The name becomes Montserrat with bold switched on.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Fix Canva/Google exports comes with a Premium pass. The file tools and the Quality scan are free.',
      },
    ],
    check: [
      'Click into a paragraph that was split and check that it now behaves as one text box.',
      'Look at the title of each slide in outline view, where PowerPoint lists real titles.',
      'Check fonts in the font box, where names like Montserrat Bold should now be Montserrat.',
      'Compare a few slides with the original design to confirm nothing moved.',
    ],
    related: [
      'fix-fonts-in-powerpoint',
      'make-powerpoint-look-professional',
      'fix-stretched-images-in-powerpoint',
    ],
  },
  {
    slug: 'make-powerpoint-look-professional',
    lang: 'en',
    group: 'fix',
    title: 'How to make a PowerPoint look professional',
    description:
      'One click fixes fonts, text sizes, colours, alignment, stretched pictures and slide numbers in an existing PowerPoint, with a report of every change.',
    tool: 'make-it-professional',
    cta: 'Make my deck professional',
    answer:
      'Drop your deck into Make it professional and press the button. It runs a fixed series of checked steps, which are fonts, font sizes, colours, alignment and spacing, stretched pictures, empty placeholders and slide numbers, and gives you back an editable deck with a report.',
    why: [
      'A deck looks unprofessional mostly because of small inconsistencies, such as different fonts, sizes that jump, colours that nearly match and boxes that almost line up. They are easy to miss one by one and tedious to fix one by one.',
      'Each step is verified against your original. A step that fails is skipped and reported, and a change that would make text overflow its box or wrap a one-line heading is never made.',
    ],
    steps: [
      'Open Make it professional and drop your .pptx file.',
      'Press Make it professional.',
      'Read the report in three groups: Fixed, Kept on purpose, Left for review.',
      'Open the Details of any step you want to understand.',
      'Download the deck and look at it in PowerPoint. Your original file is never changed.',
    ],
    problems: [
      {
        problem: 'Some shapes lie outside the slide.',
        fix: 'They are listed for you and never moved, because a shape parked off the slide may be on purpose.',
      },
      {
        problem: 'Two text boxes overlap.',
        fix: 'Overlaps are listed for you to decide, not moved.',
      },
      {
        problem: 'A colour looks off but was not changed.',
        fix: 'A colour that may be a deliberate accent is left and listed under Left for review.',
      },
      {
        problem: 'You only want one kind of fix.',
        fix: 'Use the single tools, such as Fix fonts, Font sizes or Stretched images, for one fix at a time.',
      },
    ],
    faq: [
      {
        q: 'What does it fix?',
        a: 'In order: fonts, font sizes, colours moved to your theme, alignment and spacing, stretched pictures, empty placeholders and slide numbers when some slides already have them.',
      },
      {
        q: 'What is Left for review?',
        a: 'Things the rules cannot decide safely, such as a colour that may be an accent or two overlapping text boxes. They stay unchanged and are listed.',
      },
      {
        q: 'Will my deck still be editable?',
        a: 'Yes. You get a normal .pptx file, and your original is never changed.',
      },
      {
        q: 'Do I need a pass?',
        a: 'Make it professional comes with a Premium pass. The file tools and the Quality scan are free.',
      },
    ],
    check: [
      'Read the three groups in the report. Fixed is what changed, Kept on purpose is what it protected, Left for review is yours to decide.',
      'Look at the slides with the most content, where fit problems appear first.',
      'Check that your brand colours are still the ones in use.',
      'Run the Quality scan afterwards to confirm the score went up.',
    ],
    related: [
      'fix-fonts-in-powerpoint',
      'uneven-text-sizes-in-powerpoint',
      'check-powerpoint-quality-before-sharing',
    ],
  },
  {
    slug: 'check-powerpoint-quality-before-sharing',
    lang: 'en',
    group: 'fix',
    title: 'How to check a PowerPoint for problems before sharing',
    description:
      'Score a PowerPoint out of 100 and see what to fix, slide by slide: fonts, small text, contrast, crowded slides, spelling and file problems. Free, in your browser.',
    tool: 'quality-scan',
    cta: 'Scan my deck',
    answer:
      'Drop your deck into the free Quality scan. It gives a score out of 100 and a list of what to fix, slide by slide, and AI checks the findings so false alarms are removed.',
    why: [
      'Most problems in a deck are easy to miss when you have looked at it for hours: a slide with tiny text, a picture that is too large, a typo in a heading, a hidden slide or a TODO left in the notes.',
      'The scan only reads your deck and never changes it. Only short snippets of slide text, such as flagged words, are sent to our AI to check the findings.',
      'A scan takes seconds and finds things a tired reader misses, so it is worth running before every important send. Run it once on the finished deck rather than at every step.',
    ],
    steps: [
      'Open the Quality scan and drop your .pptx file.',
      'The scan runs straight away. You get a score and the number of issues.',
      'Open Details for every issue, grouped by slide.',
      'Use the one-click links to the tool that fixes each kind of issue.',
      'Scan again after fixing, and download the report if you need to share it.',
    ],
    problems: [
      {
        problem: 'A word is flagged but it is a company name.',
        fix: 'The AI check removes names like OLX or Zomato from the issues. Findings it dismisses are listed separately with a reason.',
      },
      {
        problem: 'The score seems low.',
        fix: 'Each issue takes points by severity, and each kind of issue counts at most three times. Fix the high severity ones first.',
      },
      {
        problem: 'The AI check was not available.',
        fix: 'You then get the rules-only report with a short note. The findings are still valid.',
      },
      {
        problem: 'You want the fixes done for you.',
        fix: 'Use Make it professional, or the single tool linked from the finding.',
      },
    ],
    faq: [
      {
        q: 'What does it check?',
        a: 'Fonts and text sizes, shapes off the slide and overlapping text, crowded slides, text contrast and colours, spelling, slide titles, alt text and language, file size, oversized pictures, hidden slides, TODO notes and macros.',
      },
      {
        q: 'How is the score worked out?',
        a: 'Every deck starts at 100. Each issue takes off points by severity: high 6, medium 3, low 1. Each kind of issue counts at most three times. Findings the AI dismisses do not count.',
      },
      {
        q: 'Is it free?',
        a: 'Yes. Quality scan is free, with no sign-up and no watermark.',
      },
    ],
    check: [
      'Fix the high severity findings first, then scan again.',
      'Open the list the AI dismissed and check that you agree with each reason.',
      'Look at the slide-by-slide list for the slides you present first.',
      'Download the report if you need to show someone what was checked.',
    ],
    related: [
      'make-powerpoint-look-professional',
      'remove-metadata-from-powerpoint',
      'fix-text-overflowing-boxes-in-powerpoint',
    ],
  },
];
