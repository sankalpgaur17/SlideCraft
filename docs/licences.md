# Third-party licences (shipped to the browser)

Recorded for step 7 (Spelling & consistency). Checked 2026-12-03 against the npm registry and the packages' own licence files.

| Package            | Version | Licence                                | Where                                                                           | Use                                                                        |
| ------------------ | ------- | -------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `nspell`           | 2.1.5   | MIT                                    | `apps/web` (runtime), `packages/tools` (dev only)                               | Hunspell-compatible spell checker, pure JavaScript, runs in the Web Worker |
| `dictionary-en`    | 4.0.0   | (MIT AND BSD) — SCOWL / en_US Hunspell | `apps/web` (data, copied to `public/dict/en-US.*`), `packages/tools` (dev only) | American English dictionary                                                |
| `dictionary-en-gb` | 3.0.0   | (MIT AND BSD) — SCOWL / en_GB Hunspell | `apps/web` (data, copied to `public/dict/en-GB.*`), `packages/tools` (dev only) | British English dictionary; also used for Indian English (en-IN)           |
| `is-buffer`        | 2.0.5   | MIT                                    | `apps/web` (runtime, a dependency of `nspell`)                                  | Buffer check used by `nspell`'s parser; ships in the worker bundle         |
| `@types/nspell`    | 2.1.6   | MIT                                    | dev only                                                                        | types                                                                      |

- The dictionary files are copied at build time by `apps/web/scripts/copy-dict-assets.mjs` together with each package's licence text (`/dict/en-US-LICENSE.txt`, `/dict/en-GB-LICENSE.txt`), served from the site itself and loaded only when a spelling check is run (about 0.55 MB each, then cached by the browser).
- **en-IN:** no licence-clean Indian English Hunspell dictionary exists on npm (`dictionary-en-in` does not exist; LibreOffice ships no en_IN), so en-IN uses the British dictionary. The UI says so.
- **Hindi:** no `dictionary-hi` on npm; a licence-clean Hindi Hunspell dictionary ≤ 5 MB was not found. Hindi spelling is listed as later.
- Engine packages (`pptx-core`, `tools`) take no new runtime dependency: the checker takes a `Speller` interface and only the web app and dev tests use nspell.
