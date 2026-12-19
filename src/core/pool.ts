/* ============================================================================
 * v5 future pool ("unborn" players).
 * The curated dataset covers 2002-2026: players whose debutYear is later than
 * the current season are held in save.futurePool (hidden from every squad,
 * transfer list and table). When the calendar reaches their debutYear they
 * enter the league as NPCs (fromFuturePool, isNewDebut) and are flagged in
 * save.newDebutIds for the NEW DEBUT badge until the end of that season.
 * ========================================================================== */
import type { FuturePlayer, GameSave, NpcState, SeedPlayer } from './types';
import { RNG, clamp } from './util';
import { playerValueM, wageKFor } from './abilities';

/** Convert a curated seed player into a future-pool entry (stats as of his debut season). */
export function toFuturePlayer(p: SeedPlayer): FuturePlayer {
  return {
    id: p.id,
    name: p.name,
    position: p.position,
    clubId: p.clubId,
    leagueId: p.leagueId,
    debutYear: p.debutYear,
    startingAge: p.startingAge,
    rating: p.rating,
    potential: p.potential,
    class: p.class,
    peakClass: p.peakClass,
    declineStartAge: p.declineStartAge,
    primeStartYear: p.primeStartYear,
    primeEndYear: p.primeEndYear,
    abilities: { ...p.abilities },
    curated: !p.generated,
    awaySquad: p.awaySquad || undefined,
  };
}

/** Turn a future-pool entry into a live NPC for the season he debuts in. */
export function futureToNpc(f: FuturePlayer, seasonStartYear: number, rng: RNG): NpcState {
  const age = clamp(f.startingAge, 16, 42);
  return {
    id: f.id,
    name: f.name,
    age,
    position: f.position as NpcState['position'],
    clubId: f.clubId,
    leagueId: f.leagueId,
    rating: f.rating,
    potential: f.potential,
    class: f.class,
    peakClass: f.peakClass,
    declineStartAge: f.declineStartAge,
    primeStartYear: f.primeStartYear,
    primeEndYear: f.primeEndYear,
    abilities: { ...f.abilities },
    xp: 0,
    xpToNextLevel: 1000,
    availableAbilityPoints: 0,
    form: 6 + rng.float(0, 1.5),
    morale: 70 + rng.int(-10, 15),
    seasonGoals: 0,
    seasonAssists: 0,
    careerGoals: 0,
    careerAssists: 0,
    seasonApps: 0,
    valueM: playerValueM(f.rating, age, f.potential),
    wageK: wageKFor(f.rating, age),
    growthModifier: 1,
    debutYear: f.debutYear,
    isNewDebut: true,
    fromFuturePool: true,
    awaySquad: f.awaySquad || undefined,
  };
}

/**
 * Introduce every future-pool player whose debutYear is <= the given year.
 * Mutates `save`; returns the newly debuted NPCs.
 */
export function promoteFuturePlayers(save: GameSave, year: number, rng: RNG): NpcState[] {
  const pool = save.futurePool ?? [];
  if (!pool.length) return [];
  const due: FuturePlayer[] = [];
  const rest: FuturePlayer[] = [];
  for (const f of pool) (f.debutYear <= year ? due : rest).push(f);
  if (!due.length) return [];
  save.futurePool = rest;
  const debuted: NpcState[] = [];
  const ids = new Set(save.newDebutIds ?? []);
  for (const f of due) {
    if (save.npc[f.id]) continue; // already active (e.g. a re-entry)
    const n = futureToNpc(f, year, rng);
    save.npc[n.id] = n;
    ids.add(n.id);
    debuted.push(n);
  }
  save.newDebutIds = [...ids];
  return debuted;
}

/** Clear the NEW DEBUT flags at the end of the season (players stay, badges go). */
export function clearNewDebutFlags(save: GameSave): void {
  for (const id of save.newDebutIds ?? []) {
    const n = save.npc[id];
    if (n) n.isNewDebut = false;
  }
  save.newDebutIds = [];
}

/** Count of future-pool players due to debut in `year` (for previews). */
export function futureDueCount(save: GameSave, year: number): number {
  return (save.futurePool ?? []).filter((f) => f.debutYear === year).length;
}

/** Is this NPC hidden from the user's squad list / transfer market (generated filler for a thin club)? */
export function isHiddenNpc(n: NpcState | undefined | null): boolean {
  return !!n && !!n.awaySquad;
}

/** Visible squad for a club (excludes generated away-squad fillers). */
export function visibleSquad(npc: Record<string, NpcState>, clubId: string): NpcState[] {
  return Object.values(npc).filter((n) => n.clubId === clubId && !n.awaySquad);
}
