// Versioned folders for the data files the tools load at run time (pdf.js data, dictionaries).
// The version is part of the URL, so the host can cache them for a year as immutable: a new
// package version is a new URL. Read by the copy scripts and by next.config.ts (which passes the
// paths to the browser code as NEXT_PUBLIC_PDFJS_BASE / NEXT_PUBLIC_DICT_BASE).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const deps = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies;
const clean = (v) => String(v).replace(/[^0-9A-Za-z.-]/g, '');

/** Folder (under public/) and URL path of the pdf.js data files, e.g. `/pdfjs/6.5.438/`. */
export const PDFJS_DIR = `pdfjs/${clean(deps['pdfjs-dist'])}`;
/** Folder (under public/) and URL path of the dictionaries, e.g. `/dict/4.0.0-3.0.0/`. */
export const DICT_DIR = `dict/${clean(deps['dictionary-en'])}-${clean(deps['dictionary-en-gb'])}`;
export const PUBLIC_DIR = join(root, 'public');
