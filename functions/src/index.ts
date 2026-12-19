/* ============================================================================
 * Cloud Functions - European Football Simulator 2002-2026
 *
 *  seedFirestore (onCall)  Admin-only seeder: streams the normalized seed JSON
 *                          (copied into functions/seed.json by `npm run sync-seed`)
 *                          into Firestore using the Admin SDK (bypasses rules).
 *                          Caller must have custom claim { seedAdmin: true }.
 *
 *  grantSeedAdmin (onCall) One-time bootstrap: if NO user holds the seedAdmin
 *                          claim yet, the caller may claim it (first caller wins).
 *                          Afterwards only existing admins can grant it to others.
 * ========================================================================== */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

initializeApp();
setGlobalOptions({ region: 'asia-southeast1', maxInstances: 5 });

const here = dirname(fileURLToPath(import.meta.url));
// seed.json is the normalized output of `npm run build:seed` (copied by `npm run sync-seed`).
function loadSeed(): any | null {
  for (const p of [resolve(here, '..', 'seed.json'), resolve(here, '..', '..', 'src', 'data', 'seed.generated.json')]) {
    try { return JSON.parse(readFileSync(p, 'utf8')); } catch { /* try next */ }
  }
  return null;
}

async function commitInBatches(db: FirebaseFirestore.Firestore, col: string, docs: { id: string; data: any }[], seededAt: FieldValue) {
  const BATCH = 400;
  for (let i = 0; i < docs.length; i += BATCH) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + BATCH)) {
      batch.set(db.collection(col).doc(d.id), { ...d.data, seededAt }, { merge: true });
    }
    await batch.commit();
  }
}

export const seedFirestore = onCall({ cors: true, timeoutSeconds: 540, memory: '512MiB' }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (req.auth?.token?.seedAdmin !== true) {
    throw new HttpsError('permission-denied', 'Only seed admins can run the seeder. Call grantSeedAdmin first (one-time bootstrap) or use `npm run seed:firestore`.');
  }
  const seed = loadSeed();
  if (!seed) throw new HttpsError('failed-precondition', 'seed.json not found in the function bundle. Run `npm run sync-seed` before deploying.');
  const force = req.data?.force === true;
  const db = getFirestore();
  const seededAt = FieldValue.serverTimestamp();

  if (!force) {
    const meta = await db.collection('meta').doc('seed').get();
    const d = meta.data();
    if (d && d.version === seed.version && (d.players === seed.players.length || d.totalPlayers === seed.players.length)) {
      return { skipped: true, message: `Seed v${seed.version} already present (${seed.players.length} players). Pass { force: true } to overwrite.` };
    }
  }

  await db.collection('meta').doc('seed').set({
    title: seed.meta.title, version: seed.version, startYear: seed.meta.startYear, endYear: seed.meta.endYear,
    players: seed.players.length, totalPlayers: seed.players.length, totalClubs: seed.clubs.length, leagues: seed.meta.leagues,
    progression: seed.progression, classTiers: seed.classTiers, tsShop: seed.tsShop, burmeseLabels: seed.burmeseLabels,
    updatedAt: new Date().toISOString(),
  }, { merge: true });
  await commitInBatches(db, 'leagues', seed.leagues.map((l: any) => ({ id: l.id, data: l })), seededAt);
  await commitInBatches(db, 'clubs', seed.clubs.map((c: any) => ({ id: c.id, data: { ...c, seedVersion: seed.version } })), seededAt);
  await commitInBatches(db, 'players', seed.players.map((p: any) => ({ id: p.id, data: { ...p, seedVersion: seed.version } })), seededAt);
  await commitInBatches(db, 'skills', seed.skills.map((s: any) => ({ id: s.id, data: { ...s, seedVersion: seed.version } })), seededAt);
  await commitInBatches(db, 'agents', seed.agents.map((a: any) => ({ id: a.id, data: { ...a, seedVersion: seed.version } })), seededAt);
  await db.collection('economy').doc('tables').set({
    currency: 'GBP', symbol: '£', classTiers: seed.classTiers, progression: seed.progression, tsShop: seed.tsShop,
    audit: seed.audit, seedVersion: seed.version, updatedAt: new Date().toISOString(),
  }, { merge: true });

  return {
    skipped: false,
    message: `Seed v${seed.version} written: ${seed.players.length} players, ${seed.clubs.length} clubs, ${seed.skills.length} skills, ${seed.agents.length} agents.`,
    players: seed.players.length, clubs: seed.clubs.length,
  };
});

/** First caller becomes seed admin (only while no admin exists). Existing admins can grant others. */
export const grantSeedAdmin = onCall({ cors: true }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const auth = getAuth();
  const targetUid = typeof req.data?.uid === 'string' && req.data.uid ? req.data.uid : uid;
  const callerIsAdmin = req.auth?.token?.seedAdmin === true;

  if (!callerIsAdmin) {
    // bootstrap: allow only when nobody is admin yet
    const admins = await auth.listUsers(1000);
    const anyAdmin = admins.users.some((u) => u.customClaims?.seedAdmin === true);
    if (anyAdmin) throw new HttpsError('permission-denied', 'A seed admin already exists. Ask them to grant you the claim.');
    if (targetUid !== uid) throw new HttpsError('permission-denied', 'You can only claim the claim for yourself.');
  }
  await auth.setCustomUserClaims(targetUid, { ...(await auth.getUser(targetUid)).customClaims, seedAdmin: true });
  return { ok: true, uid: targetUid, message: 'seedAdmin claim granted. Sign out and back in (or refresh your ID token) for it to take effect.' };
});
