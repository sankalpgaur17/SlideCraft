const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const MS = 'http://schemas.microsoft.com/office/2006/relationships';
const MS18 = 'http://schemas.microsoft.com/office/2018/10/relationships';

/** Relationship types the file tools name in their verification expectations. */
export const REL = {
  notesSlide: `${R}/notesSlide`,
  oleObject: `${R}/oleObject`,
  hyperlink: `${R}/hyperlink`,
  comments: [`${R}/comments`, `${R}/commentAuthors`, `${MS18}/comments`, `${MS18}/authors`],
  customProps: `${R}/custom-properties`,
  thumbnail: `${PR}/metadata/thumbnail`,
  macros: [`${MS}/vbaProject`, `${MS}/attachedToolbars`, `${R}/control`, `${R}/vmlDrawing`],
} as const;

const PML = 'application/vnd.openxmlformats-officedocument.presentationml.';
/** Slides, layouts, masters and notes. */
export const isSlideLike = (ct: string | undefined): boolean =>
  ct !== undefined &&
  [
    'slide+xml',
    'slideLayout+xml',
    'slideMaster+xml',
    'notesSlide+xml',
    'notesMaster+xml',
    'handoutMaster+xml',
  ].some((s) => ct === PML + s);
