#!/usr/bin/env node
/* global process, console, URL */
// Writes wrangler.deploy.json: wrangler.jsonc plus the D1 binding `DB` for one environment.
// Used by the deploy workflow once it knows the database id (the id is not a secret, but it
// differs per Cloudflare account, so it is not committed).
//
//   node scripts/with-d1.mjs <payments-test|production> <database_name> <database_id>
import { readFileSync, writeFileSync } from 'node:fs';

const [envName, dbName, dbId] = process.argv.slice(2);
if (
  // never staging: the live beta site uses the staging gateway
  !['payments-test', 'production'].includes(envName) ||
  !/^[a-z0-9-]{1,64}$/.test(dbName ?? '') ||
  !/^[0-9a-f-]{36}$/.test(dbId ?? '')
) {
  console.error('usage: with-d1.mjs <payments-test|production> <database_name> <database_id>');
  process.exit(1);
}

/** JSON with comments and trailing commas (as wrangler.jsonc) to plain JSON. */
export function stripJsonc(text) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      out += c;
      if (c === '\\') out += text[++i];
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
      out += c;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2) + 1;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

const here = new URL('../', import.meta.url);
const config = JSON.parse(stripJsonc(readFileSync(new URL('wrangler.jsonc', here), 'utf8')));
config.env[envName].d1_databases = [
  { binding: 'DB', database_name: dbName, database_id: dbId, migrations_dir: 'migrations' },
];
writeFileSync(new URL('wrangler.deploy.json', here), `${JSON.stringify(config, null, 2)}\n`);
console.log(`wrangler.deploy.json: D1 ${dbName} bound as DB for ${envName}`);
