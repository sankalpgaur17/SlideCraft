import type { PptxPackage } from '@slidecraft/pptx-core';
import { ToolError, ToolErrorCode } from '../errors.js';

/** File name without folders and without a PowerPoint extension; `presentation` when empty. */
export function baseName(fileName: string | undefined): string {
  const leaf = (fileName ?? '').split(/[\\/]/).pop() ?? '';
  const stem = leaf.replace(/\.(pptx|pptm|potx|ppsx|ppt|pot|pps)$/i, '').trim();
  return stem === '' ? 'presentation' : stem;
}

/** File extension for a package kind. */
export const extOf = (kind: PptxPackage['kind']): string => kind;

/** Two-digit (or wider) zero-padded number. */
export const pad = (n: number): string => String(n).padStart(2, '0');

/** Lower-case slug of letters and digits (any script) joined by `-`, at most 60 characters. */
export function slugify(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

export function invalid(message: string, detail?: Record<string, unknown>): ToolError {
  return new ToolError(ToolErrorCode.INVALID_OPTION, message, detail);
}

/** Reads an optional boolean option, rejecting other types. */
export function flag(options: object, key: string, fallback: boolean): boolean {
  const v = (options as Record<string, unknown>)[key];
  if (v === undefined) return fallback;
  if (typeof v !== 'boolean') throw invalid(`Option "${key}" must be true or false`, { [key]: v });
  return v;
}

export const isRels = (p: string): boolean => p.toLowerCase().endsWith('.rels');
