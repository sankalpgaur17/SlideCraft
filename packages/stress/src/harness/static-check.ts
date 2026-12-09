import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Failure } from './types.js';

const NODE_USE = [
  { re: /from\s+['"]node:[\w/]+['"]/, what: 'node: import' },
  {
    re: /from\s+['"](fs|path|os|crypto|child_process|worker_threads|zlib|stream|buffer|util)['"]/,
    what: 'Node core import',
  },
  { re: /\brequire\s*\(/, what: 'require()' },
  { re: /\bBuffer\s*[.(]/, what: 'Buffer' },
  {
    re: /\bprocess\s*\.\s*(env|argv|exit|cwd|nextTick|memoryUsage|platform|versions)\b/,
    what: 'process',
  },
  { re: /\b__dirname\b|\b__filename\b/, what: '__dirname' },
  { re: /\bsetImmediate\s*\(/, what: 'setImmediate' },
];

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.ts$/.test(n) && !/\.d\.ts$/.test(n)) out.push(p);
  }
  return out;
}

/** O11: Node-only APIs on the normal path of the engine and tools sources (tests/scripts excluded). */
export function webWorkerSafety(repoRoot: string): Failure[] {
  const out: Failure[] = [];
  for (const pkg of ['packages/pptx-core/src', 'packages/tools/src', 'packages/ai-providers/src']) {
    let files: string[];
    try {
      files = walk(join(repoRoot, pkg));
    } catch {
      continue;
    }
    for (const file of files) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
        for (const u of NODE_USE)
          if (u.re.test(code))
            out.push({
              caseId: '-',
              family: '-',
              tool: pkg,
              oracle: 'O11',
              severity: pkg.includes('ai-providers') ? 'P2' : 'P1',
              cause: `O11:${u.what}`,
              message: `${relative(repoRoot, file)}:${i + 1}: ${u.what}: ${line.trim().slice(0, 100)}`,
              repro: `grep -n "${u.what}" ${relative(repoRoot, file)}`,
            });
      });
    }
  }
  return out;
}
