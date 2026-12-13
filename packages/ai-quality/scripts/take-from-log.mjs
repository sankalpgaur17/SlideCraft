/* global process, Buffer, console */
// Writes the state file and refreshed fixtures of a live run back into the package, from the
// run's job log (lines `AIQ_FILE <path> <base64 gzip>`). Usage:
//   gh api repos/<owner>/<repo>/actions/jobs/<job id>/logs > job.log
//   node packages/ai-quality/scripts/take-from-log.mjs job.log
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const log = readFileSync(process.argv[2] ?? 'job.log', 'utf8');
let n = 0;
for (const m of log.matchAll(/AIQ_FILE (\S+) ([A-Za-z0-9+/=]+)/g)) {
  const path = m[1];
  // only the state file and fixtures, never a path outside them
  if (path !== 'state.json' && !/^fixtures\/[a-z0-9-]+\.json$/.test(path)) continue;
  const text = gunzipSync(Buffer.from(m[2], 'base64')).toString('utf8');
  JSON.parse(text);
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  n++;
}
console.log(`${n} files written`);
