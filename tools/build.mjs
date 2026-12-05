// Baut das statische Paket fuer Cloudflare Pages.
// Aufruf: node tools/build.mjs  ->  dist/
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = resolve(ROOT, 'dist');
const ENTRIES = ['index.html', 'css', 'js', 'assets'];
const HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'
`;

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

for (const entry of ENTRIES) {
  await cp(resolve(ROOT, entry), resolve(OUT, entry), { recursive: true });
}

await writeFile(resolve(OUT, '_headers'), HEADERS, 'utf8');
await writeFile(resolve(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\n', 'utf8');

console.log('FROSTLINIE: statisches Paket in dist/ erzeugt.');
