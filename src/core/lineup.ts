/* ============================================================================
 * Line-up builder: assign the best XI to formation slots (with role affinity).
 * ========================================================================== */
import type { FormationId, GameSave, NpcState, Position, SeedData } from './types';
import { FORMATIONS } from './constants';

/** How well a natural position fits a formation slot (0..1). */
export function roleAffinity(natural: string, slot: Position): number {
  if (natural === slot) return 1;
  const table: Record<string, Partial<Record<Position, number>>> = {
    ST: { CF: 0.95, SS: 0.9, LW: 0.7, RW: 0.7, CAM: 0.55 },
    CF: { ST: 0.95, SS: 0.9, CAM: 0.65, LW: 0.55, RW: 0.55 },
    SS: { CF: 0.9, ST: 0.85, CAM: 0.8 },
    LW: { LM: 0.85, RW: 0.8, ST: 0.72, CF: 0.6, CAM: 0.62, LWB: 0.6 } as any,
    RW: { RM: 0.85, LW: 0.8, ST: 0.72, CF: 0.6, CAM: 0.62 },
    LM: { LW: 0.9, CM: 0.6, LB: 0.55, CAM: 0.55 },
    RM: { RW: 0.9, CM: 0.6, RB: 0.55, CAM: 0.55 },
    CAM: { CM: 0.78, CF: 0.7, SS: 0.8, ST: 0.6, LW: 0.55, RW: 0.55 },
    CM: { CAM: 0.75, CDM: 0.75, LM: 0.65, RM: 0.65 },
    CDM: { CM: 0.82, CB: 0.62 },
    CB: { CDM: 0.6, LB: 0.35, RB: 0.35 },
    LB: { CB: 0.55, LM: 0.6, LW: 0.35, RB: 0.2 },
    RB: { CB: 0.55, RM: 0.6, RW: 0.35, LB: 0.2 },
    GK: {},
  };
  return table[natural]?.[slot] ?? 0.2;
}

export interface LineupCandidate { id: string; position: string; rating: number; injured?: boolean; isCareer?: boolean }

/** Career player's effective rating for lineup scoring (average of key attacking attributes). */
export function careerLineupRating(p: NonNullable<GameSave['player']>): number {
  const a = p.abilities;
  const keyAvg = (a.shooting + a.pace + a.positioning + a.dribbling + a.short_passing) / 5;
  const all = Object.values(a).reduce((s, v) => s + v, 0) / Object.keys(a).length;
  return Math.round((keyAvg + all) / 2);
}

/**
 * Greedy best XI: fill slots by highest (rating * affinity).
 * In career modes the career player is a guaranteed starter when fit (the user's avatar must
 * play): if the greedy pass leaves them out, the weakest same-group slot is replaced by them.
 */
export function buildAutoLineup(seed: SeedData, formation: FormationId, clubId: string, npcs: Record<string, NpcState>, careerPlayer?: GameSave['player']): string[] {
  const slots = FORMATIONS[formation]?.slots;
  if (!slots || !slots.length) return [];
  // v5: generated `awaySquad` fillers (loaned-out / reserve players) are used only when a
  // club has fewer than 11 first-team players available (early-2002 squads are thin).
  const pool = Object.values(npcs).filter((p) => p.clubId === clubId);
  const firstTeam = pool.filter((p) => !p.awaySquad);
  const usable = firstTeam.length >= 11 ? firstTeam : pool;
  const candidates: LineupCandidate[] = usable
    .map((p) => ({ id: p.id, position: p.position, rating: p.rating, injured: !!p.injury }));
  const careerEligible = !!careerPlayer && careerPlayer.clubId === clubId;
  if (careerPlayer && careerEligible) {
    candidates.push({ id: 'CAREER', position: careerPlayer.profile.position, rating: careerLineupRating(careerPlayer), injured: !!careerPlayer.injury, isCareer: true });
  }
  const chosen: string[] = [];
  const used = new Set<string>();
  for (const slot of slots) {
    let best: LineupCandidate | null = null;
    let bestScore = -1;
    for (const c of candidates) {
      if (used.has(c.id) || c.injured) continue;
      const score = c.rating * roleAffinity(c.position, slot.role);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (!best) {
      // fallback: any unused fit player
      best = candidates.find((c) => !used.has(c.id)) ?? null;
    }
    if (best) { used.add(best.id); chosen.push(best.id); }
  }
  // Guarantee the career player starts when fit.
  if (careerPlayer && careerEligible && !careerPlayer.injury && !chosen.includes('CAREER')) {
    const careerPos = careerPlayer.profile.position;
    let target = -1;
    // 1) weakest slot with good affinity for the career player's position
    let bestAff = 0.55;
    for (let i = 0; i < chosen.length; i++) {
      const aff = roleAffinity(careerPos, slots[i].role);
      const cur = candidates.find((c) => c.id === chosen[i]);
      if (aff >= bestAff && cur && !cur.isCareer) { bestAff = aff; target = i; }
    }
    // 2) otherwise the weakest slot overall (never the goalkeeper unless the career player is a GK)
    if (target < 0) {
      let weakest = Infinity;
      for (let i = 0; i < chosen.length; i++) {
        const cur = candidates.find((c) => c.id === chosen[i]);
        if (!cur || cur.isCareer) continue;
        if (slots[i].role === 'GK' && careerPos !== 'GK') continue;
        if (cur.rating < weakest) { weakest = cur.rating; target = i; }
      }
    }
    if (target >= 0) chosen[target] = 'CAREER';
  }
  return chosen;
}

/** Swap two lineup slots. */
export function swapLineup(lineup: string[], i: number, j: number): string[] {
  const out = [...lineup];
  if (i < 0 || j < 0 || i >= out.length || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** Auto-pick: replace an injured/unavailable slot from the bench. */
export function repairLineup(lineup: string[], formation: FormationId, candidates: LineupCandidate[]): string[] {
  const slots = FORMATIONS[formation].slots;
  const out = [...lineup];
  while (out.length < slots.length) out.push('');
  const used = new Set(out.filter(Boolean));
  for (let i = 0; i < slots.length; i++) {
    const cur = candidates.find((c) => c.id === out[i]);
    if (cur && !cur.injured) continue;
    let best: LineupCandidate | null = null; let bs = -1;
    for (const c of candidates) {
      if (used.has(c.id) || c.injured) continue;
      const s = c.rating * roleAffinity(c.position, slots[i].role);
      if (s > bs) { bs = s; best = c; }
    }
    if (best) { if (out[i]) used.delete(out[i]); out[i] = best.id; used.add(best.id); }
  }
  return out;
}

/** Get the slot role a player occupies in the lineup (for match role). */
export function roleInLineup(formation: FormationId, index: number): Position | null {
  return FORMATIONS[formation].slots[index]?.role ?? null;
}
