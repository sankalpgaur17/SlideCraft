# pptx-core Step 1 (Package Reader/Writer) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An isomorphic TypeScript package that safely opens a `.pptx/.pptm/.potx/.ppsx`, exposes its parts and relationships, writes it back without damage, and verifies integrity — proven by tests on generated and hostile decks, with CI.

**Architecture:** Our own small ZIP central-directory reader/writer (so limits are checked before inflating and unchanged parts are copied as their original compressed bytes), using `fflate` only for inflate/deflate. An order-preserving XML tree on top of `saxes` for parts that are read or edited. An OPC layer (content types, relationships, reachability) and a `PptxPackage` object on top.

**Tech Stack:** Node 22, pnpm 10 workspaces, TypeScript 6.0.x (strict), Vitest 5 + `@vitest/coverage-v8`, ESLint 10 + typescript-eslint 8, Prettier 3, `fflate` 0.8.x, `saxes` 6.x; dev-only `pptxgenjs` 4.x for the generated corpus. GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-30-ai-fixing-and-pptx-core-design.md` (§6 is this step). Background: `docs/slidecraft-context.md` §5.

## Global Constraints

- `packages/pptx-core/src` must use no Node-only and no DOM-only APIs (no `Buffer`, `fs`, `path`, `document`, `window`). Only ES2022 + `TextEncoder`/`TextDecoder`.
- Never mutate the input `Uint8Array`; every write returns a new one.
- All failures are `PptxError` with a `code` from `ErrorCode`; never let raw library errors escape public functions.
- Default limits: max 10,000 entries; 500 MB total uncompressed; 100 MB per entry; 200:1 compression ratio per entry (checked only for entries whose uncompressed size > 1 MB).
- Reject entry names that are absolute (`/…`, `C:…`), contain `..` segments, `\`, or NUL, or that duplicate another name case-insensitively.
- Reject any XML containing `<!DOCTYPE`; no entities beyond the five built-ins and numeric references.
- Accepted main content types (exactly these four):
  - `application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml` → `pptx`
  - `application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml` → `pptm`
  - `application/vnd.openxmlformats-officedocument.presentationml.template.main+xml` → `potx`
  - `application/vnd.openxmlformats-officedocument.presentationml.slideshow.main+xml` → `ppsx`
- Strict OOXML (any namespace/relationship type under `http://purl.oclc.org/ooxml/`) → `STRICT_OOXML`.
- Written archives: `[Content_Types].xml` first, then original entry order, then new parts; DOS timestamp fixed at 1980-01-01 00:00; no data descriptors; never ZIP64 (refuse to write > 4 GiB).
- Licences of runtime deps: MIT/Apache-2.0/BSD/ISC only.
- Never commit `corpus/`. Generated decks live in memory or the OS temp dir.
- Conventional commits; end each commit message with the session attribution lines.
- Coverage ≥ 90% lines for `packages/pptx-core/src`.

## Review Focus

1. Real decks written by other tools use data descriptors (flag bit 3) and sometimes ZIP64 records even when small → must open normally. Tests in Task 2.
2. A header that declares a small size but inflates to much more (bomb hiding behind a lie) → must stop at the declared size with `ZIP_CORRUPT`, never allocate beyond it. Test in Task 2.
3. Non-Latin text (Devanagari, Arabic), a UTF-8 BOM, and character references like `&#xA;` in XML → text must survive parse → serialise exactly. Tests in Task 4 and Task 6 corpus.
4. Relationship targets that are absolute (`/ppt/slides/slide1.xml`), percent-encoded (`my%20image.png`), or differ in case from the ZIP entry name → must resolve to the existing part. Tests in Task 5.
5. Part extensions in a different case than the `Default` content type (`image1.JPEG` vs `Extension="jpeg"`) → content type must still be found. Test in Task 5.

---

## File Structure

```
package.json                 root: workspace scripts (lint, typecheck, test, build, format)
pnpm-workspace.yaml
tsconfig.base.json
eslint.config.js
.prettierrc.json  .editorconfig  .nvmrc (22)
.github/workflows/ci.yml
packages/pptx-core/
  package.json               name @slidecraft/pptx-core, exports "." and "./internal"
  tsconfig.json              src only, lib ES2022, types []
  tsconfig.test.json         src + test, types ["node"]
  vitest.config.ts           coverage thresholds
  src/
    env.d.ts                 minimal TextEncoder/TextDecoder declarations
    errors.ts                ErrorCode, PptxError
    limits.ts                Limits, DEFAULT_LIMITS
    zip/crc32.ts             crc32()
    zip/cfb.ts               detectCfb()
    zip/read.ts              readZip(), inflateEntry()
    zip/write.ts             writeZip()
    xml/tree.ts              node types
    xml/parse.ts             parseXml()
    xml/serialize.ts         serializeXml()
    opc/names.ts             normalizePartName(), relsPartFor(), resolveTarget()
    opc/content-types.ts     parse/serialize/lookup content types
    opc/rels.ts              parse/serialize relationships
    package.ts               PptxPackage
    open.ts                  openPackage()
    reachability.ts          reachableParts()
    write.ts                 writePackage()
    verify.ts                verifyPackage()
    index.ts                 public API
    internal.ts              editing API (tests + step-3 operation layer)
  test/
    helpers/zip-builder.ts   hand-rolled ZIP bytes for hostile cases
    helpers/corpus.ts        generateCorpus() via pptxgenjs
    helpers/fixtures.ts      tiny PNG/JPEG constants
    *.test.ts                one per src module + invariants.test.ts
```

---

### Task 1: Monorepo scaffold, CI, errors, limits, CRC32

**Files:**

- Create: everything in the root list above; `packages/pptx-core/{package.json,tsconfig.json,tsconfig.test.json,vitest.config.ts}`; `src/env.d.ts`, `src/errors.ts`, `src/limits.ts`, `src/zip/crc32.ts`, `src/index.ts` (exports errors + limits for now)
- Test: `packages/pptx-core/test/crc32.test.ts`, `test/errors.test.ts`

**Interfaces:**

- Produces:
  - `enum`-like `const ErrorCode` (string values = keys): `NOT_ZIP, ZIP_CORRUPT, ZIP_TOO_MANY_ENTRIES, ZIP_TOO_LARGE, ZIP_ENTRY_TOO_LARGE, ZIP_RATIO_EXCEEDED, ZIP_UNSAFE_PATH, ZIP_DUPLICATE_ENTRY, ZIP_UNSUPPORTED_METHOD, ZIP_ENCRYPTED_ENTRY, ZIP_TOO_LARGE_TO_WRITE, ENCRYPTED, LEGACY_PPT, STRICT_OOXML, MISSING_CONTENT_TYPES, MISSING_MAIN_PART, UNSUPPORTED_FORMAT, XML_DOCTYPE_FORBIDDEN, XML_MALFORMED, PART_NOT_FOUND, PART_EXISTS, PART_REACHABLE, CRC_MISMATCH`; `type ErrorCode`.
  - `class PptxError extends Error { readonly code: ErrorCode; readonly detail?: Record<string, unknown>; constructor(code, message, detail?) }`
  - `interface Limits { maxEntries: number; maxTotalUncompressed: number; maxEntryUncompressed: number; maxRatio: number; ratioCheckMinSize: number }`, `DEFAULT_LIMITS` with the Global Constraints values (`ratioCheckMinSize = 1_048_576`).
  - `crc32(data: Uint8Array, seed?: number): number` (unsigned, standard IEEE polynomial `0xEDB88320`, table-based).

- [ ] **Step 1:** Create root workspace files. Root scripts: `lint` = `eslint .`, `format` = `prettier --check .`, `typecheck` = `pnpm -r typecheck`, `test` = `pnpm -r test`, `build` = `pnpm -r build`. Package scripts: `typecheck` = `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.test.json --noEmit`, `test` = `vitest run --coverage`, `build` = `tsc -p tsconfig.json` to `dist/`. `"type": "module"`, `"sideEffects": false`. Add deps `fflate`, `saxes`; devDeps `pptxgenjs`, `vitest`, `@vitest/coverage-v8`, `typescript@~6.0.3`, `eslint`, `typescript-eslint`, `prettier`, `@types/node@^22`. Run `pnpm install`; commit `pnpm-lock.yaml`.
- [ ] **Step 2:** `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module`/`moduleResolution` `NodeNext`, `target` ES2022, `verbatimModuleSyntax`. Package `tsconfig.json`: `lib: ["ES2022"]`, `types: []`, `include: ["src"]` — this is the browser-safety check (any `Buffer`/`document` fails typecheck). `env.d.ts` declares only `TextEncoder.encode(s): Uint8Array` and `TextDecoder(label?, {fatal?}).decode(u8): string`.
- [ ] **Step 3: Write failing tests**

```ts
// crc32.test.ts
expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
expect(crc32(new Uint8Array())).toBe(0);
const a = new TextEncoder().encode('hello '),
  b = new TextEncoder().encode('world');
expect(crc32(b, crc32(a))).toBe(crc32(new TextEncoder().encode('hello world')));
// errors.test.ts
const e = new PptxError(ErrorCode.ENCRYPTED, 'x', { a: 1 });
expect(e).toBeInstanceOf(Error);
expect(e.code).toBe('ENCRYPTED');
expect(e.detail).toEqual({ a: 1 });
expect(DEFAULT_LIMITS.maxEntries).toBe(10_000);
```

- [ ] **Step 4:** Run `pnpm --filter @slidecraft/pptx-core exec vitest run` → FAIL (modules missing).
- [ ] **Step 5:** Implement `errors.ts`, `limits.ts`, `crc32.ts`.
- [ ] **Step 6:** Run tests → PASS. Run `pnpm lint && pnpm typecheck` → clean.
- [ ] **Step 7:** `.github/workflows/ci.yml`: on `push` and `pull_request`; ubuntu-latest; `pnpm/action-setup` (version from root `packageManager` field `pnpm@10.28.0`), `actions/setup-node` with `node-version-file: .nvmrc` and `cache: pnpm`; steps `pnpm install --frozen-lockfile`, `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Job name `ci` (this is the status check the user will require on `main`).
- [ ] **Step 8:** Commit `chore: scaffold pnpm monorepo, CI, pptx-core errors/limits/crc32`; push branch; confirm the CI run is green with `gh api repos/sankalpgaur17/SlideCraft/actions/runs?branch=claude/laughing-gauss-lr6lbc`. If the push of the workflow file is refused for missing `workflow` permission, report to the user and continue.

---

### Task 2: ZIP reader with limits and CFB detection

**Files:**

- Create: `src/zip/cfb.ts`, `src/zip/read.ts`, `test/helpers/zip-builder.ts`
- Test: `test/zip-read.test.ts`, `test/cfb.test.ts`

**Interfaces:**

- Consumes: `PptxError`, `ErrorCode`, `Limits`, `DEFAULT_LIMITS`, `crc32`.
- Produces:
  - `detectCfb(bytes: Uint8Array): 'encrypted' | 'legacy-ppt' | null` — `null` unless the first 8 bytes are `D0 CF 11 E0 A1 B1 1A E1`; `'encrypted'` if the UTF-16LE string `EncryptionInfo` occurs anywhere in the buffer, else `'legacy-ppt'`.
  - `interface ZipEntry { name: string; method: 0 | 8; crc32: number; compressedSize: number; uncompressedSize: number; raw: Uint8Array /* subarray view of compressed data */ }`
  - `readZip(bytes: Uint8Array, limits?: Limits): ZipEntry[]` — central-directory order; directory entries (name ending `/`) are skipped.
  - `inflateEntry(entry: ZipEntry): Uint8Array` — method 0 returns a copy; method 8 inflates with fflate's streaming `Inflate`, aborting with `ZIP_CORRUPT` as soon as output exceeds `uncompressedSize`; final length ≠ declared or CRC ≠ `entry.crc32` → `CRC_MISMATCH`.
  - test helper `buildZip(files: Array<{ name: string; data: Uint8Array; method?: 0 | 8; declaredSize?: number; dataDescriptor?: boolean; zip64?: boolean; encryptedFlag?: boolean }>): Uint8Array` — writes local headers, central directory, EOCD (and ZIP64 EOCD + locator + extra field when `zip64`).

`readZip` algorithm (the order matters for safety):

1. Find EOCD signature `0x06054b50` scanning back from the end (max 65,557 bytes); none → `NOT_ZIP`.
2. If entry count/offset fields are `0xFFFF`/`0xFFFFFFFF` or a ZIP64 locator (`0x07064b50`) precedes EOCD, read the ZIP64 EOCD (`0x06064b50`) for count/size/offset.
3. Check entry count against `maxEntries` **before** reading entries.
4. For each central header (`0x02014b50`): name (UTF-8 if flag bit 11, else CP437 → treat bytes < 0x80 as ASCII and others as-is via latin1); sizes and local offset (ZIP64 extra field id `0x0001` when needed); flag bit 0 → `ZIP_ENCRYPTED_ENTRY`; method ∉ {0, 8} → `ZIP_UNSUPPORTED_METHOD`; path checks → `ZIP_UNSAFE_PATH`; case-insensitive duplicate → `ZIP_DUPLICATE_ENTRY`; per-entry and running-total size checks; ratio check.
5. Data offset = local header offset + 30 + local name length + local extra length (read from the local header, not the central one); slice `raw` by central `compressedSize`; out of bounds → `ZIP_CORRUPT`.

- [ ] **Step 1: Write failing tests** (`zip-read.test.ts`), each building input with `buildZip` or `fflate.zipSync`:
  - two stored + deflated files → names in order, `inflateEntry` returns original bytes, `raw` is a view (`raw.buffer === input.buffer`).
  - entry `docProps/` (directory) is skipped.
  - `dataDescriptor: true` → reads fine (sizes from central directory).
  - `zip64: true` → reads fine.
  - non-ZIP bytes → `NOT_ZIP`; truncated central directory → `ZIP_CORRUPT`.
  - 10,001 empty entries → `ZIP_TOO_MANY_ENTRIES` (and with `{...DEFAULT_LIMITS, maxEntries: 5}` six entries fail).
  - names `../x.xml`, `/x.xml`, `C:/x.xml`, `a\\b.xml`, `a\u0000b` → each `ZIP_UNSAFE_PATH`.
  - `ppt/a.xml` + `PPT/A.xml` → `ZIP_DUPLICATE_ENTRY`.
  - 2 MB of zeros deflated (ratio ≫ 200) → `ZIP_RATIO_EXCEEDED`; 500 KB of zeros → no error (below `ratioCheckMinSize`).
  - `maxEntryUncompressed: 1000` with a 2,000-byte entry → `ZIP_ENTRY_TOO_LARGE`; total over `maxTotalUncompressed` → `ZIP_TOO_LARGE`.
  - `encryptedFlag: true` → `ZIP_ENCRYPTED_ENTRY`; method 12 → `ZIP_UNSUPPORTED_METHOD`.
  - **Review Focus 2:** 5 MB zeros deflated with `declaredSize: 100` → `inflateEntry` throws `ZIP_CORRUPT` (assert via `expect(() => …).toThrow` and check `code`).
  - corrupted CRC → `CRC_MISMATCH`.
  - input buffer bytes unchanged after `readZip` (compare to a copy).
- [ ] **Step 2:** `cfb.test.ts`: CFB signature + UTF-16LE `EncryptionInfo` → `'encrypted'`; signature only → `'legacy-ppt'`; ZIP bytes → `null`.
- [ ] **Step 3:** Run → FAIL.
- [ ] **Step 4:** Implement `cfb.ts`, `read.ts`, `zip-builder.ts`.
- [ ] **Step 5:** Run → PASS; lint + typecheck clean.
- [ ] **Step 6:** Commit `feat(pptx-core): safe ZIP reader with limits and CFB detection`.

---

### Task 3: ZIP writer

**Files:**

- Create: `src/zip/write.ts`
- Test: `test/zip-write.test.ts`

**Interfaces:**

- Consumes: `ZipEntry`, `readZip`, `inflateEntry`, `crc32`.
- Produces: `interface WriteEntry { name: string; method: 0 | 8; crc32: number; compressedSize: number; uncompressedSize: number; data: Uint8Array /* compressed bytes */ }` (a `ZipEntry` is assignable with `data = raw`); `writeZip(entries: WriteEntry[]): Uint8Array`; `deflateEntry(name: string, content: Uint8Array): WriteEntry` (fflate `deflateSync`, level 6; empty content → method 0).

Writer emits local header (version 20, flag bit 11 set, fixed DOS time `0x0000`/date `0x0021`), data, then central directory and EOCD, in the given order. Total size or any offset ≥ 2³² or > 65,535 entries → `ZIP_TOO_LARGE_TO_WRITE`.

- [ ] **Step 1: Write failing tests:**
  - `readZip(writeZip(entries))` returns same names, CRCs, sizes; `inflateEntry` gives original content.
  - copying entries from `readZip(fflateZip)` straight into `writeZip` keeps each `raw` byte-identical (`expect(out.raw).toEqual(in.raw)`).
  - `writeZip(x)` called twice is byte-identical.
  - non-ASCII name `ppt/media/छवि.png` round-trips.
  - Node's own unzip compatibility: write to temp file, run `unzip -t` via `child_process` if available (skip test when `unzip` missing) → exit 0.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(pptx-core): deterministic ZIP writer`.

---

### Task 4: XML tree, parser, serialiser

**Files:**

- Create: `src/xml/tree.ts`, `src/xml/parse.ts`, `src/xml/serialize.ts`
- Test: `test/xml.test.ts`

**Interfaces:**

- Produces:
  - `type XmlNode = XmlElement | XmlText | XmlComment | XmlPI | XmlCData`
  - `interface XmlElement { type: 'element'; name: string /* qualified, e.g. "p:sp" */; attrs: Array<[string, string]> /* source order, includes xmlns */; children: XmlNode[]; selfClosing: boolean }`
  - `interface XmlText { type: 'text'; value: string }`, `XmlComment { type: 'comment'; value }`, `XmlPI { type: 'pi'; target; body }`, `XmlCData { type: 'cdata'; value }`
  - `interface XmlDocument { prolog: string /* raw text before root element, verbatim, incl. XML declaration and any whitespace/comments; BOM stripped */; bom: boolean; root: XmlElement; epilog: string /* raw text after root */ }`
  - `parseXml(text: string): XmlDocument` — saxes with `xmlns: false` (names stay qualified; no namespace processing, so prefixes are preserved exactly). `doctype` event → `XML_DOCTYPE_FORBIDDEN`; any saxes error → `XML_MALFORMED` with the saxes message in `detail`.
  - `serializeXml(doc: XmlDocument): string` — prolog + root + epilog (prepend `\uFEFF` if `bom`); attributes `name="value"` escaping `& < "` and `\t \n \r` as `&#x9; &#xA; &#xD;`; text escaping `& < >` (and `\r` as `&#xD;`); self-closing elements written `<a/>`.
  - `parseXmlBytes(bytes: Uint8Array): XmlDocument` and `serializeXmlBytes(doc): Uint8Array` (UTF-8; decode with `fatal: true` → `XML_MALFORMED` on bad UTF-8).

- [ ] **Step 1: Write failing tests:**
  - PowerPoint-style sample (declaration with `standalone="yes"`, `p:`/`a:` prefixes, `mc:AlternateContent` with `mc:Ignorable`, an unknown `<x:foo>` element, attribute order `b="1" a="2"`) → `serializeXml(parseXml(s)) === s`.
  - Element order and whitespace text nodes preserved: `<a:p><a:r><a:t> x </a:t></a:r><a:r/></a:p>` round-trips exactly.
  - **Review Focus 3:** text `नमस्ते مرحبا`, a BOM-prefixed document, and `<a:t>a&#xA;b</a:t>` → serialised output re-parses to identical text values; BOM retained.
  - `<!DOCTYPE x [<!ENTITY e "boom">]><x>&e;</x>` → `XML_DOCTYPE_FORBIDDEN`; `<x>&e;</x>` → `XML_MALFORMED`; `<a><b></a>` → `XML_MALFORMED`.
  - comments, PIs and CDATA round-trip.
  - mutation: push a new child element into root, serialise, re-parse → present.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (prolog/epilog: take raw source slices before the root's start position and after its end, using saxes `position`). **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(pptx-core): order-preserving hardened XML tree`.

---

### Task 5: OPC names, content types, relationships

**Files:**

- Create: `src/opc/names.ts`, `src/opc/content-types.ts`, `src/opc/rels.ts`
- Test: `test/opc.test.ts`

**Interfaces:**

- Consumes: `XmlDocument`, `parseXmlBytes`, `serializeXmlBytes`.
- Produces:
  - `normalizePartName(zipName: string): string` → leading `/`, percent-decoded (`my%20image.png` → `/my image.png`).
  - `zipNameFor(partName: string): string` → strip leading `/` (inverse).
  - `relsPartFor(partName: string): string` (`/ppt/slides/slide1.xml` → `/ppt/slides/_rels/slide1.xml.rels`; `/` → `/_rels/.rels`).
  - `resolveTarget(sourcePart: string, target: string): string` — absolute targets used as-is; relative resolved against the source part's folder; `..` resolved; percent-decoded; result normalised.
  - `interface ContentTypes { defaults: Map<string /* lower-case ext */, string>; overrides: Map<string /* lower-case part name */, string>; doc: XmlDocument }`; `parseContentTypes(bytes): ContentTypes`; `contentTypeOf(ct, partName): string | undefined` (override first, then default by lower-cased extension); `setOverride(ct, partName, type)`, `removeOverride(ct, partName)`, `ensureDefault(ct, ext, type)`; `serializeContentTypes(ct): Uint8Array` (edits the underlying `doc`, so untouched entries keep order).
  - `interface Relationship { id: string; type: string; target: string; targetMode: 'Internal' | 'External' }`; `interface RelsPart { rels: Relationship[]; doc: XmlDocument }`; `parseRels(bytes): RelsPart`; `addRel(rp, type, target, mode?) : string /* new id "rIdN", N = max existing numeric + 1 */`; `removeRel(rp, id)`; `serializeRels(rp): Uint8Array`.
  - Part lookup is case-insensitive: the package keeps a `Map<lowercase partName, partName>`.

- [ ] **Step 1: Write failing tests:**
  - `relsPartFor` for slide and root; `resolveTarget('/ppt/slides/slide1.xml', '../media/image1.png') === '/ppt/media/image1.png'`.
  - **Review Focus 4:** `resolveTarget(src, '/ppt/slides/slide2.xml')` absolute; `'../media/my%20image.png'` → `/ppt/media/my image.png`.
  - **Review Focus 5:** `<Default Extension="jpeg" …/>` and part `/ppt/media/image1.JPEG` → type found.
  - Override wins over default; unknown → `undefined`.
  - `addRel` on rels with `rId1, rId7` → `rId8`; `removeRel` then serialise/parse → gone; External target kept verbatim (`https://example.com/a b`) — not resolved, not decoded.
  - Unchanged `parseRels`/`serializeRels` and content-types round-trip byte-identical on pptxgenjs-style samples.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(pptx-core): OPC names, content types and relationships`.

---

### Task 6: `openPackage` and the read API, plus the generated corpus

**Files:**

- Create: `src/package.ts`, `src/open.ts`, `test/helpers/corpus.ts`, `test/helpers/fixtures.ts`
- Modify: `src/index.ts`
- Test: `test/open.test.ts`

**Interfaces:**

- Consumes: Tasks 1–5.
- Produces:
  - `type PackageKind = 'pptx' | 'pptm' | 'potx' | 'ppsx'`
  - `interface OpenOptions { limits?: Limits }`
  - `openPackage(bytes: Uint8Array, options?: OpenOptions): PptxPackage`
  - `class PptxPackage` (read API, public):
    - `readonly kind: PackageKind`, `readonly mainPart: string` (e.g. `/ppt/presentation.xml`)
    - `listParts(): string[]` (part names, archive order, excludes `[Content_Types].xml`)
    - `hasPart(name): boolean` (case-insensitive)
    - `contentType(name): string | undefined`
    - `getBytes(name): Uint8Array` (inflated, cached) — missing → `PART_NOT_FOUND`
    - `getXml(name): XmlDocument` (parsed lazily, cached; caller must not mutate — mutation goes through `internal`)
    - `relationships(sourcePart: string): readonly Relationship[]` (`'/'` = package rels; empty if no rels part)
    - `resolve(sourcePart, rel: Relationship): string | null` (null for External)
  - `generateCorpus(): Promise<Array<{ name: string; bytes: Uint8Array }>>` (memoised) producing decks: `text-basic` (16:9, title + bullets), `notes-10` (10 slides with notes), `table` (4×5 table), `charts` (bar + pie, which embed workbooks), `images` (PNG + JPEG from `fixtures.ts`), `layout-4x3` (`LAYOUT_4x3`), `scripts` (Devanagari + Arabic text, `rtlMode` on the Arabic run), `master` (`defineSlideMaster` with logo + placeholder). Each via `pres.write({ outputType: 'uint8array' })`.

`openPackage` order: `detectCfb` → `ENCRYPTED`/`LEGACY_PPT`; `readZip`; `[Content_Types].xml` missing → `MISSING_CONTENT_TYPES`; `/_rels/.rels` officeDocument relationship (transitional type `http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument`) — if only the Strict type `http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument` is present, or the main part's root element namespace starts with `http://purl.oclc.org/ooxml/` → `STRICT_OOXML`; target missing → `MISSING_MAIN_PART`; main content type not one of the four → `UNSUPPORTED_FORMAT`.

- [ ] **Step 1: Write failing tests:**
  - every corpus deck opens; `kind === 'pptx'`; `mainPart === '/ppt/presentation.xml'`; `listParts()` includes `/ppt/slides/slide1.xml`; slide 1 content type is `application/vnd.openxmlformats-officedocument.presentationml.slide+xml`.
  - `notes-10`: presentation rels contain 10 slide relationships; each slide's rels include a notesSlide.
  - `relationships('/ppt/slides/slide1.xml')` in `images` resolves to an existing `/ppt/media/…` part.
  - rewriting the main override content type to the `.pptm`, `.potx`, `.ppsx` values (via a rebuilt ZIP in the test) → `kind` is `pptm`/`potx`/`ppsx`; to `application/vnd.ms-excel` → `UNSUPPORTED_FORMAT`.
  - hostile: remove `[Content_Types].xml` → `MISSING_CONTENT_TYPES`; point officeDocument at a missing part → `MISSING_MAIN_PART`; Strict root rel type → `STRICT_OOXML`; CFB buffers → `ENCRYPTED` / `LEGACY_PPT`; DOCTYPE injected into `presentation.xml` → `XML_DOCTYPE_FORBIDDEN` when `getXml` is called.
  - `getBytes('/nope.xml')` → `PART_NOT_FOUND`; `hasPart('/PPT/PRESENTATION.XML') === true`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(pptx-core): openPackage, read API and generated test corpus`.

---

### Task 7: Internal editing API, reachability, `writePackage`

**Files:**

- Create: `src/internal.ts`, `src/reachability.ts`, `src/write.ts`
- Modify: `src/package.ts` (dirty tracking), `src/index.ts` (export `writePackage`), `packages/pptx-core/package.json` (`"./internal"` export)
- Test: `test/write.test.ts`

**Interfaces:**

- Consumes: `PptxPackage`, ZIP writer, OPC helpers.
- Produces (all in `internal.ts`, not re-exported from `index.ts`):
  - `setPartXml(pkg, partName, doc: XmlDocument): void` (marks dirty)
  - `setPartBytes(pkg, partName, bytes: Uint8Array): void` (marks dirty)
  - `addPart(pkg, partName, bytes, contentType: string): void` — exists → `PART_EXISTS`; adds Override (or uses an existing matching Default)
  - `removePart(pkg, partName): void` — missing → `PART_NOT_FOUND`; reachable → `PART_REACHABLE` (rule below)
  - `addRelationship(pkg, sourcePart, type, target, mode?): string` and `removeRelationship(pkg, sourcePart, id): void` (create/update the rels part, marked dirty)
  - `reachableParts(pkg): Set<string>` — BFS from `'/'` over internal relationships; includes rels parts of reachable parts.
  - public `writePackage(pkg: PptxPackage): Uint8Array`

`removePart` rule: the part must be unreachable (`reachableParts` does not contain it) — otherwise throw `PART_REACHABLE`. Removing also deletes its Override and its own rels part.

`writePackage`: `[Content_Types].xml` first (re-serialised only if content types changed, else original raw); every other entry in original order — clean parts copied as their original `ZipEntry` (`data = raw`), dirty parts via `deflateEntry`; removed parts omitted; new parts appended in insertion order.

- [ ] **Step 1: Write failing tests** (over every corpus deck):
  - no edits: `readZip(writePackage(pkg))` has the same names in the same order (Content_Types first), and every entry's `raw` and `crc32` equal the input's.
  - idempotence: `w1 = writePackage(openPackage(x))`; `w2 = writePackage(openPackage(w1))`; `expect(w2).toEqual(w1)`.
  - edit one part: `setPartXml` on slide 1 after adding an attribute → only that entry's bytes differ; re-open shows the attribute.
  - `addPart('/ppt/custom/x.xml', …, 'application/xml')` + `addRelationship('/ppt/presentation.xml', …)` → re-opened package lists the part, content type resolves, relationship resolves.
  - `removePart` on a reachable slide → `PART_REACHABLE`; after `removeRelationship` from presentation rels → removal succeeds, part and Override gone.
  - input `Uint8Array` unchanged after open + edit + write.
  - `reachableParts` on `charts` includes the embedded workbook (`/ppt/embeddings/…xlsx`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(pptx-core): internal edit API, reachability and writer`.

---

### Task 8: Verifier, corpus-wide invariants, coverage gate, handoff

**Files:**

- Create: `src/verify.ts`, `test/invariants.test.ts`
- Modify: `src/index.ts`, `CLAUDE.md`, `README.md` (create: what the repo is, how to run `pnpm install && pnpm test`)
- Test: `test/verify.test.ts`

**Interfaces:**

- Consumes: everything above.
- Produces:
  - `interface IntegrityProblem { code: 'DANGLING_RELATIONSHIP' | 'MISSING_CONTENT_TYPE' | 'SLIDE_LIST_MISMATCH' | 'COUNT_CHANGED'; part?: string; detail: string }`
  - `interface IntegrityReport { ok: boolean; partCount: number; relationshipCount: number; slideCount: number; problems: IntegrityProblem[] }`
  - `verifyPackage(bytes: Uint8Array, baseline?: IntegrityReport): IntegrityReport` — re-opens with `openPackage` (errors propagate as `PptxError`); checks every internal relationship target exists; every part has a content type; `p:sldIdLst/p:sldId` count equals the number of slide relationships of the main part; with `baseline`, any of the three counts differing → `COUNT_CHANGED`. `ok = problems.length === 0`.

- [ ] **Step 1: Write failing tests:**
  - `verify.test.ts`: every corpus deck → `ok: true`, `slideCount` matches the deck definition (`notes-10` → 10); removing a slide's media part bytes from the ZIP (rebuilt in test) → `DANGLING_RELATIONSHIP`; deleting a Default for `png` → `MISSING_CONTENT_TYPE`; deleting one `p:sldId` → `SLIDE_LIST_MISMATCH`; baseline from original vs. a version with an extra part → `COUNT_CHANGED`.
  - `invariants.test.ts`: for every corpus deck, `verifyPackage(writePackage(openPackage(x)), verifyPackage(x)).ok === true`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Run the full gate from the repo root: `pnpm install --frozen-lockfile && pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build` → all pass; coverage summary shows ≥ 90% lines for `src` (Vitest fails below threshold).
- [ ] **Step 6:** Update `CLAUDE.md` Status (step 1 done, test counts, known gaps: LibreOffice open-check deferred to step 7; Strict OOXML refused) and Next step (step 2: document model + inheritance resolver — brainstorm first). Add `README.md`.
- [ ] **Step 7:** Commit `feat(pptx-core): integrity verifier and corpus invariants`; push; confirm CI green; tell the user which status check (`ci`) to require on `main`; open a PR from `claude/laughing-gauss-lr6lbc` to `main` only after the user has reviewed the passing results and agreed.
