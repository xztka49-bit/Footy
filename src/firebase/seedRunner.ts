/* ============================================================================
 * Browser-side seeder orchestrator.
 *   - Initialises Firebase, ensures an authenticated user (anonymous or real),
 *     then streams the normalized seed into Firestore through the JS SDK.
 *   - NOTE: Firestore rules only allow seed writes for users with the
 *     `seedAdmin` custom claim. Regular players should rely on
 *     `npm run seed:firestore` (Admin SDK) which bypasses rules.
 * ========================================================================== */
import { getSeed } from '../core/seed';
import { doc, getDoc, setDoc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { initFirebase, getDb, getFirebaseAuth, ensureAuth, getCurrentUser, getFirebaseStatus } from './client';
import { seedToWriter, createBrowserWriter, type SeedProgress, type SeedProgressFn } from './seedFirestore';

export interface SeedRunResult {
  ok: boolean;
  written: number;
  skipped: boolean;
  message: string;
  progressLog: SeedProgress[];
}

let running = false;

export function isSeeding(): boolean {
  return running;
}

/** Run the browser seeder. Throws nothing: returns a structured result. */
export async function runBrowserSeeder(onProgress?: SeedProgressFn, options?: { force?: boolean }): Promise<SeedRunResult> {
  const progressLog: SeedProgress[] = [];
  const report = (p: SeedProgress) => { progressLog.push(p); onProgress?.(p); };
  if (running) return { ok: false, written: 0, skipped: false, message: 'Seeder already running.', progressLog };
  running = true;
  try {
    const status = await initFirebase();
    if (!status.configured) {
      return { ok: false, written: 0, skipped: false, message: `Firebase is not configured (${status.reason ?? 'missing env vars'}). Using local mode instead.`, progressLog };
    }
    let user = getCurrentUser();
    if (!user) user = await ensureAuth();
    if (!user) {
      return { ok: false, written: 0, skipped: false, message: 'Could not sign in (Auth may be disabled or Anonymous sign-in not enabled in the Firebase console).', progressLog };
    }
    const db = getDb();
    const auth = getFirebaseAuth();
    if (!db || !auth) return { ok: false, written: 0, skipped: false, message: 'Firestore/Auth not ready.', progressLog };

    const sdk = { doc, getDoc, setDoc, writeBatch, serverTimestamp };
    const writer = await createBrowserWriter(db, sdk);
    const seed = getSeed();
    report({ step: 'start', done: 0, total: seed.players.length });
    const res = await seedToWriter(seed, writer, report, options);
    const msg = res.skipped
      ? `Firestore already has seed v${seed.version} (${seed.players.length} players). Nothing to write - use "Force re-seed" to overwrite.`
      : `Seed complete: ${res.written} collections/datasets written (${seed.players.length} players, ${seed.clubs.length} clubs, ${seed.skills.length} skills, ${seed.agents.length} agents).`;
    return { ok: true, written: res.written, skipped: res.skipped, message: msg, progressLog };
  } catch (e: any) {
    const code = e?.code ?? '';
    let hint = '';
    if (code === 'permission-denied') hint = ' Firestore rules rejected the write: the signed-in user needs the `seedAdmin` custom claim. Use `npm run seed:firestore` (Admin SDK) or `npm run seed:claim` to grant it.';
    else if (code === 'unavailable') hint = ' Firestore is unreachable - check your connection / project id.';
    return { ok: false, written: 0, skipped: false, message: `Seeding failed: ${e?.message ?? e}.${hint}`, progressLog };
  } finally {
    running = false;
  }
}

/** Read the meta/seed doc to show what is currently deployed in Firestore. */
export async function fetchSeedMeta(): Promise<{ version: string; players: number; updatedAt: string } | null> {
  try {
    const status = await initFirebase();
    if (!status.configured) return null;
    if (!getCurrentUser()) await ensureAuth();
    const db = getDb();
    if (!db) return null;
    const snap = await getDoc(doc(db, 'meta', 'seed'));
    if (!snap.exists()) return null;
    const d: any = snap.data();
    return { version: d.version ?? '?', players: d.players ?? d.totalPlayers ?? 0, updatedAt: d.updatedAt ?? '' };
  } catch {
    return null;
  }
}

export { getFirebaseStatus };
