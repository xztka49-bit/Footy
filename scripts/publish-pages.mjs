#!/usr/bin/env node
/* ============================================================================
 * Publish the built app to docs/ for the legacy GitHub Pages builder.
 *
 * The repository's Pages site is configured as "Deploy from a branch":
 * main -> /docs. This script builds the app with Vite and syncs dist/ into
 * docs/, so a push to main publishes the new build straight away.
 *
 * Usage:
 *   node scripts/publish-pages.mjs            # build + sync into docs/
 *   node scripts/publish-pages.mjs --no-build  # sync the existing dist/
 * ========================================================================== */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const docs = resolve(root, 'docs');
const noBuild = process.argv.includes('--no-build');

function run(cmd, args) {
  execSync([cmd, ...args].join(' '), { cwd: root, stdio: 'inherit', shell: '/bin/bash' });
}

if (!noBuild) {
  console.log('› building…');
  run('npm', ['run', 'build']);
}

if (!existsSync(resolve(dist, 'index.html'))) {
  console.error('✗ dist/index.html is missing - run the build first.');
  process.exit(1);
}

console.log('› syncing dist/ -> docs/');
rmSync(docs, { recursive: true, force: true });
mkdirSync(docs, { recursive: true });
cpSync(dist, docs, { recursive: true });

// GitHub Pages serves 404.html for unknown paths; keep a friendly fallback.
if (!existsSync(resolve(docs, '404.html'))) {
  writeFileSync(
    resolve(docs, '404.html'),
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Footy Master</title><style>body{background:#070d1a;color:#e8eefc;font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;text-align:center}' +
      'a{color:#86efac}</style></head><body><div><h1>⚽ Footy Master</h1>' +
      '<p>That page does not exist.</p><p><a href="./">← Back to the game</a></p></div></body></html>\n',
  );
}

// .nojekyll keeps the _next-free asset folders intact for the Pages builder.
writeFileSync(resolve(docs, '.nojekyll'), '');

console.log('✓ docs/ is ready. Commit and push it:');
console.log('  git add docs && git commit -m "Publish built app to docs/" && git push origin main');
