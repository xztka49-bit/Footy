#!/usr/bin/env node
/* ============================================================================
 * Firestore seeder (Node / Admin SDK) - "Seed JSON to Firestore".
 *
 * Usage:
 *   npm run seed:firestore                 # uses GOOGLE_APPLICATION_CREDENTIALS
 *   npm run seed:firestore -- --force      # overwrite even if seed version matches
 *   npm run seed:firestore -- --dry-run    # build + validate, do not connect
 *   npm run seed:firestore -- --emulator   # write to local emulator (FIRESTORE_EMULATOR_HOST)
 *   npm run seed:firestore -- --project my-project-id
 *
 * Credentials (never committed, never shipped to the browser):
 *   export GOOGLE_APPLICATION_CREDENTIALS=/abs/path/serviceAccountKey.json
 *   or: gcloud auth application-default login
 *   or: FIRESTORE_EMULATOR_HOST=localhost:8080
 *
 * The script is idempotent: deterministic doc ids + set(..., { merge: true }).
 * It first runs `scripts/build-seed.mjs` logic in-memory (seedBuilder) so the
 * written data is always the normalized/cleaned seed (OCR fixes applied).
 * ========================================================================== */
import { build } from 'esbuild';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { mkdirSync } from 'node:fs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const opt = (f, d = null) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };

const force = has('--force');
const dryRun = has('--dry-run');
const useEmulator = has('--emulator') || !!process.env.FIRESTORE_EMULATOR_HOST;
const projectArg = opt('--project');

// ---- 1. Build normalized seed in-memory via esbuild bundle ----
const outDir = resolve(tmpdir(), 'footy-seed-build');
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, 'seedBuilder.mjs');
await build({ entryPoints: [resolve(root, 'src/core/seedBuilder.ts')], bundle: true, format: 'esm', platform: 'node', outfile: outFile, logLevel: 'error' });
const { buildSeed } = await import(pathToFileURL(outFile).href);

const raw = JSON.parse(readFileSync(resolve(root, 'src/data/seed-source.json'), 'utf8'));
const seed = buildSeed(raw);

// Keep the generated JSON in sync so the app + repo always show the same normalized seed.
try {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(resolve(root, 'src/data/seed.generated.json'), JSON.stringify(seed, null, 1));
} catch { /* non-fatal */ }

console.log(`Seed built: ${seed.players.length} players, ${seed.clubs.length} clubs, ${seed.leagues.length} leagues, ${seed.skills.length} skills, ${seed.agents.length} agents, ${seed.audit.fixes.length} OCR fixes.`);
console.log(`Leagues: ${Object.entries(seed.audit.stats.leagues).map(([k, v]) => `${k}=${v}`).join(', ')}`);

if (dryRun) {
  console.log('--dry-run: validated only, nothing written.');
  process.exit(0);
}

// ---- 2. Admin SDK init ----
let admin;
try {
  admin = await import('firebase-admin');
} catch {
  console.error('\n[failed] firebase-admin is not installed. Run:  npm install --save-dev firebase-admin');
  process.exit(1);
}

const saPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
const projectId = projectArg || process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || 'footy-game-6ee0f';

try {
  if (useEmulator) {
    if (!process.env.FIRESTORE_EMULATOR_HOST) process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
    admin.initializeApp({ projectId });
    console.log(`Using Firestore emulator at ${process.env.FIRESTORE_EMULATOR_HOST} (project ${projectId}).`);
  } else if (saPath) {
    if (!existsSync(saPath)) throw new Error(`GOOGLE_APPLICATION_CREDENTIALS points to a missing file: ${saPath}`);
    admin.initializeApp({ credential: admin.credential.cert(JSON.parse(readFileSync(saPath, 'utf8'))), projectId });
    console.log(`Using service account ${saPath} (project ${projectId}).`);
  } else {
    // Application Default Credentials (gcloud auth application-default login / metadata server)
    admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId });
    console.log(`Using Application Default Credentials (project ${projectId}).`);
  }
} catch (e) {
  console.error(`\n[failed] Could not initialise Firebase Admin: ${e?.message ?? e}`);
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to a service account JSON key (Firebase Console > Project settings > Service accounts > Generate new private key),');
  console.error('or run `gcloud auth application-default login`, or use --emulator for local testing.');
  process.exit(1);
}

const db = admin.firestore();

// ---- 3. Writer adapter (Admin SDK) ----
const writer = {
  async get(col, id) {
    try { const s = await db.collection(col).doc(id).get(); return s.exists ? s.data() : null; } catch { return null; }
  },
  async set(col, id, data) {
    await db.collection(col).doc(id).set({ ...data, seededAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  },
  async setMany(col, docs) {
    const BATCH = 400;
    for (let i = 0; i < docs.length; i += BATCH) {
      const batch = db.batch();
      for (const d of docs.slice(i, i + BATCH)) {
        batch.set(db.collection(col).doc(d.id), { ...d.data, seededAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
      }
      await batch.commit();
      process.stdout.write(`\r  ${col}: ${Math.min(i + BATCH, docs.length)}/${docs.length} written`);
    }
    process.stdout.write('\n');
  },
};

// ---- 4. Write (same logic as browser: seedToWriter from the bundled seedBuilder deps) ----
// seedFirestore.ts imports only types + constants; bundle it to reuse the exact writer logic.
const sfOut = resolve(outDir, 'seedFirestore.mjs');
await build({ entryPoints: [resolve(root, 'src/firebase/seedFirestore.ts')], bundle: true, format: 'esm', platform: 'node', outfile: sfOut, logLevel: 'error' });
const { seedToWriter } = await import(pathToFileURL(sfOut).href);

try {
  const res = await seedToWriter(seed, writer, (p) => { /* progress printed per collection above */ }, { force });
  if (res.skipped) {
    console.log(`\nFirestore already contains seed v${seed.version} with ${seed.players.length} players. Nothing written (use --force to overwrite).`);
  } else {
    console.log(`\nSeed v${seed.version} written to Firestore: ${res.written} datasets.`);
    console.log('Collections: meta/seed, leagues, clubs, players, skills, agents, economy/tables.');
  }
  // Verify counts
  const check = await Promise.all(['players', 'clubs', 'leagues', 'skills', 'agents'].map(async (c) => {
    try { const agg = await db.collection(c).count().get(); return `${c}=${agg.data().count}`; } catch { return `${c}=?`; }
  }));
  console.log('Verified:', check.join(', '));
  process.exit(0);
} catch (e) {
  console.error(`\n[failed] Write error: ${e?.message ?? e}`);
  console.error('Common causes: wrong project id, service account lacks "Cloud Datastore User"/"Firebase Admin" role, or Firestore API not enabled.');
  process.exit(1);
}
