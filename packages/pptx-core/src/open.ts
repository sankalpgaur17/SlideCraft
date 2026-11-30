import { ErrorCode, PptxError } from './errors.js';
import { DEFAULT_LIMITS, type Limits } from './limits.js';
import { contentTypeOf, parseContentTypes } from './opc/content-types.js';
import { decodePartName, partKey } from './opc/names.js';
import { PptxPackage, type PackageKind, type PartRef } from './package.js';
import { detectCfb } from './zip/cfb.js';
import { inflateEntry, readZip } from './zip/read.js';

export interface OpenOptions {
  limits?: Limits;
}

const REL_OFFICE_DOCUMENT =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
const REL_OFFICE_DOCUMENT_STRICT =
  'http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument';
const STRICT_NS_PREFIX = 'http://purl.oclc.org/ooxml/';

const MAIN_TYPES: Record<string, PackageKind> = {
  'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml': 'pptx',
  'application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml': 'pptm',
  'application/vnd.openxmlformats-officedocument.presentationml.template.main+xml': 'potx',
  'application/vnd.openxmlformats-officedocument.presentationml.slideshow.main+xml': 'ppsx',
};

const CONTENT_TYPES = '[Content_Types].xml';

function strict(): PptxError {
  return new PptxError(ErrorCode.STRICT_OOXML, 'Strict OOXML presentations are not supported');
}

/** Opens a .pptx/.pptm/.potx/.ppsx package for reading. Never mutates `bytes`. */
export function openPackage(bytes: Uint8Array, options: OpenOptions = {}): PptxPackage {
  const cfb = detectCfb(bytes);
  if (cfb === 'encrypted') {
    throw new PptxError(ErrorCode.ENCRYPTED, 'The file is password-protected');
  }
  if (cfb === 'legacy-ppt') {
    throw new PptxError(ErrorCode.LEGACY_PPT, 'Legacy binary .ppt files are not supported');
  }

  const entries = readZip(bytes, options.limits ?? DEFAULT_LIMITS);

  const ctEntry = entries.find((e) => e.name.toLowerCase() === CONTENT_TYPES.toLowerCase());
  if (!ctEntry) {
    throw new PptxError(ErrorCode.MISSING_CONTENT_TYPES, '[Content_Types].xml is missing');
  }
  const index = new Map<string, PartRef>();
  for (const e of entries) {
    if (e === ctEntry) continue;
    const name = decodePartName(e.name);
    const key = partKey(name);
    if (index.has(key)) {
      throw new PptxError(
        ErrorCode.ZIP_DUPLICATE_ENTRY,
        `Duplicate part after normalisation: ${name}`,
        {
          part: name,
        },
      );
    }
    index.set(key, { partName: name, entry: e });
  }

  const contentTypes = parseContentTypes(inflateEntry(ctEntry));
  const pkg0 = new PptxPackage('pptx', '', {
    entries,
    index,
    contentTypes,
    contentTypesEntry: ctEntry,
  });

  const rels = pkg0.relationships('/');
  const transitional = rels.find((r) => r.type === REL_OFFICE_DOCUMENT);
  if (!transitional) {
    if (rels.some((r) => r.type === REL_OFFICE_DOCUMENT_STRICT)) throw strict();
    throw new PptxError(ErrorCode.MISSING_MAIN_PART, 'No officeDocument relationship in package');
  }
  const mainPart = pkg0.resolve('/', transitional);
  const mainRef = mainPart === null ? undefined : index.get(partKey(mainPart));
  if (mainPart === null || !mainRef) {
    throw new PptxError(ErrorCode.MISSING_MAIN_PART, 'Main presentation part is missing');
  }

  const root = pkg0.getXml(mainPart).root;
  if (
    root.attrs.some(
      ([k, v]) => (k === 'xmlns' || k.startsWith('xmlns:')) && v.startsWith(STRICT_NS_PREFIX),
    )
  ) {
    throw strict();
  }

  const type = contentTypeOf(contentTypes, mainPart);
  const kind = type === undefined ? undefined : MAIN_TYPES[type];
  if (kind === undefined) {
    throw new PptxError(
      ErrorCode.UNSUPPORTED_FORMAT,
      `Unsupported main part content type: ${type ?? '(none)'}`,
      { contentType: type },
    );
  }
  return new PptxPackage(kind, mainRef.partName, {
    entries,
    index,
    contentTypes,
    contentTypesEntry: ctEntry,
  });
}
