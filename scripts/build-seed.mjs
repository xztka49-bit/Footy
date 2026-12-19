#!/usr/bin/env node
/* Builds src/data/seed.generated.json from src/data/seed-source.json.
 * The Vite app uses the same builder at runtime; this script is for the
 * Firestore seeder (Node) and for exporting a cleaned JSON for inspection.
 * Usage: node scripts/build-seed.mjs
 */
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(tmpdir(), 'footy-seed-build');
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, 'seedBuilder.mjs');

await build({
  entryPoints: [resolve(root, 'src/core/seedBuilder.ts')],
  bundle: true, format: 'esm', platform: 'node', outfile: outFile, logLevel: 'error',
});
const mod = await import(pathToFileURL(outFile).href);
const raw = JSON.parse(readFileSync(resolve(root, 'src/data/seed-source.json'), 'utf8'));
const seed = mod.buildSeed(raw);
writeFileSync(resolve(root, 'src/data/seed.generated.json'), JSON.stringify(seed, null, 1));
console.log(`seed.generated.json: ${seed.players.length} players, ${seed.clubs.length} clubs, ${seed.audit.fixes.length} OCR fixes, ${seed.audit.manualChecklist.length} checklist items`);
