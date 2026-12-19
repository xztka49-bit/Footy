/* Seed entry: builds the normalized seed once from the uploaded JSON. */
import raw from '../data/seed-source.json';
import type { GameSave, RawSeed, SeedData } from './types';
import { buildSeed } from './seedBuilder';

let cached: SeedData | null = null;
/** cache of per-save effective seeds (keyed by save id + custom club id) */
const effectiveCache = new Map<string, SeedData>();

export function getSeed(): SeedData {
  if (!cached) cached = buildSeed(raw as unknown as RawSeed);
  return cached;
}

export function setSeedForTests(seed: SeedData | null): void {
  cached = seed;
  effectiveCache.clear();
}

/**
 * Seed snapshot for a save. Saves without a custom club share the cached seed object.
 * career_club saves get a derived seed where the replaced club is swapped for the custom club
 * (so club names, strengths, stadiums, tables and fixtures all resolve consistently).
 */
export function seedForSave(save: GameSave | null | undefined): SeedData {
  const base = getSeed();
  const custom = save?.customClub;
  if (!save || !custom) return base;
  const key = `${save.id}:${custom.id}`;
  const hit = effectiveCache.get(key);
  if (hit) return hit;
  const replaced = save.replacedClubId;
  const clubs = base.clubs.filter((c) => c.id !== custom.id && c.id !== replaced).concat([custom]);
  const eff: SeedData = { ...base, clubs };
  effectiveCache.set(key, eff);
  return eff;
}

export type { SeedData };
