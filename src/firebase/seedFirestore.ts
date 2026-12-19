/* ============================================================================
 * One-time "Seed JSON to Firestore" utility (idempotent upsert).
 *   - Writes leagues, clubs, players, skills, agents, economy + meta to Firestore.
 *   - Uses deterministic document ids (player P001.., club CL_..., etc.) and
 *     setDoc(..., { merge: true }) so re-running updates in place, never duplicates.
 *   - Works in the browser (authenticated user, rules allow the seeder doc) and
 *     in Node (Admin SDK, scripts/seed-firestore.mjs).
 * ========================================================================== */
import type { SeedData } from '../core/types';
import { ALL_ABILITIES, ECONOMY } from '../core/constants';

export interface SeedProgress { step: string; done: number; total: number; }
export type SeedProgressFn = (p: SeedProgress) => void;

/** Flatten a SeedPlayer into a Firestore-friendly document (abilities as a map). */
export function playerDoc(p: SeedData['players'][number], seedVersion: string) {
  return {
    id: p.id, name: p.name, position: p.position, clubId: p.clubId, club: p.club, leagueId: p.leagueId, league: p.league,
    debutYear: p.debutYear, startingAge: p.startingAge, rating: p.rating, class: p.class, potential: p.potential,
    primeStartYear: p.primeStartYear, primeEndYear: p.primeEndYear, peakClass: p.peakClass, declineStartAge: p.declineStartAge,
    xp: p.xp, xpToNextLevel: p.xpToNextLevel, availableAbilityPoints: p.availableAbilityPoints,
    abilities: p.abilities, preferredFoot: p.preferredFoot, nationality: p.nationality, jersey: p.jersey,
    skillPool: p.skillPool, generated: !!p.generated, seedVersion,
  };
}

export function clubDoc(c: SeedData['clubs'][number], seedVersion: string) {
  return {
    id: c.id, name: c.name, leagueId: c.leagueId, strength: c.strength, reputation: c.reputation, budgetM: c.budgetM,
    stadiumCapacity: c.stadiumCapacity, ticketPrice: c.ticketPrice, colors: c.colors, isTopClub: c.isTopClub,
    squadIds: c.squadIds, isGenerated: !!c.isGenerated, seedVersion,
  };
}

export interface FirestoreWriter {
  set(collection: string, id: string, data: any): Promise<void>;
  setMany(collection: string, docs: { id: string; data: any }[]): Promise<void>;
}

/** Write the whole normalized seed through a generic writer (browser SDK or Admin SDK). */
export async function seedToWriter(seed: SeedData, writer: FirestoreWriter, onProgress?: SeedProgressFn, options?: { force?: boolean }): Promise<{ written: number; skipped: boolean }> {
  const total = 1 + seed.leagues.length + seed.clubs.length + seed.players.length + seed.skills.length + seed.agents.length;
  let done = 0;
  const tick = (step: string) => { done++; onProgress?.({ step, done, total }); };

  // meta: skip when already seeded with same version unless forced
  if (!options?.force) {
    const existing = await (writer as any).get?.('meta', 'seed');
    if (existing && existing.version === seed.version && existing.players === seed.players.length) {
      return { written: 0, skipped: true };
    }
  }
  await writer.set('meta', 'seed', {
    title: seed.meta.title, version: seed.version, startYear: seed.meta.startYear, endYear: seed.meta.endYear,
    totalPlayers: seed.players.length, totalClubs: seed.clubs.length, leagues: seed.meta.leagues,
    progression: seed.progression, classTiers: seed.classTiers, tsShop: seed.tsShop, burmeseLabels: seed.burmeseLabels,
    updatedAt: new Date().toISOString(),
  });
  tick('meta');

  await writer.setMany('leagues', seed.leagues.map((l) => ({ id: l.id, data: l })));
  tick('leagues');

  await writer.setMany('clubs', seed.clubs.map((c) => ({ id: c.id, data: clubDoc(c, seed.version) })));
  tick('clubs');

  await writer.setMany('players', seed.players.map((p) => ({ id: p.id, data: playerDoc(p, seed.version) })));
  tick('players');

  await writer.setMany('skills', seed.skills.map((s) => ({ id: s.id, data: { ...s, seedVersion: seed.version } })));
  tick('skills');

  await writer.setMany('agents', seed.agents.map((a) => ({ id: a.id, data: { ...a, seedVersion: seed.version } })));
  tick('agents');

  await writer.set('economy', 'tables', {
    currency: ECONOMY.currency, symbol: ECONOMY.symbol, economy: ECONOMY, classTiers: seed.classTiers,
    progression: seed.progression, tsShop: seed.tsShop, abilityLabels: { en: ALL_ABILITIES, my: seed.burmeseLabels },
    audit: seed.audit, seedVersion: seed.version, updatedAt: new Date().toISOString(),
  });
  tick('economy');

  return { written: done, skipped: false };
}

/** Browser writer backed by the Firebase JS SDK (batched writes, 400 docs per batch). */
export async function createBrowserWriter(db: any, sdk: any): Promise<FirestoreWriter & { get(c: string, id: string): Promise<any | null> }> {
  const BATCH = 400;
  return {
    async set(col, id, data) {
      await sdk.setDoc(sdk.doc(db, col, id), { ...data, seededAt: sdk.serverTimestamp() }, { merge: true });
    },
    async setMany(col, docs) {
      for (let i = 0; i < docs.length; i += BATCH) {
        const batch = sdk.writeBatch(db);
        for (const d of docs.slice(i, i + BATCH)) batch.set(sdk.doc(db, col, d.id), { ...d.data, seededAt: sdk.serverTimestamp() }, { merge: true });
        await batch.commit();
      }
    },
    async get(col, id) {
      try { const s = await sdk.getDoc(sdk.doc(db, col, id)); return s.exists() ? s.data() : null; } catch { return null; }
    },
  };
}
