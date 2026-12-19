/* ============================================================================
 * Ability, XP, training, growth and valuation engines.
 * ========================================================================== */
import type { Abilities, AbilityKey, ClassTier, NpcState, Position, ProgressionSystem, SeedPlayer } from './types';
import { ALL_ABILITIES, CORE_ABILITIES } from './constants';
import { RNG, clamp } from './util';
import { overallFor } from './seedBuilder';

export const CORE_ABILITY_KEYS: AbilityKey[] = CORE_ABILITIES.map((c) => c.ability);

export function abilitiesForPosition(position: Position): AbilityKey[] {
  return CORE_ABILITIES.filter((c) => c.positions.includes(position)).map((c) => c.ability);
}

/** Starting ability template for a created player (0-99 scale, ~45-55 baseline). */
export function baseAbilitiesFor(position: Position, rng: RNG): Abilities {
  const a = {} as Abilities;
  const isGk = position === 'GK';
  for (const k of ALL_ABILITIES) {
    if (k.startsWith('gk_')) a[k] = isGk ? 52 + rng.int(-4, 6) : 12 + rng.int(0, 8);
    else if (isGk) a[k] = k === 'positioning' ? 50 : 34 + rng.int(0, 10);
    else a[k] = 48 + rng.int(0, 8);
  }
  // position flavour
  const flavour: Partial<Record<Position, Partial<Record<AbilityKey, number>>>> = {
    ST: { shooting: 8, positioning: 6, heading: 5, pace: 4 },
    CF: { shooting: 6, positioning: 5, short_passing: 4, strength: 4 },
    LW: { pace: 8, dribbling: 7, shooting: 3 },
    RW: { pace: 8, dribbling: 7, shooting: 3 },
    CAM: { short_passing: 6, vision: 6, creativity: 6, dribbling: 4 },
    CM: { short_passing: 6, vision: 4, stamina: 5, long_passing: 4 },
    CDM: { tackling: 6, interceptions: 6, stamina: 5, strength: 4 },
    CB: { defending: 7, heading: 6, strength: 6, tackling: 5 },
    LB: { pace: 6, tackling: 4, stamina: 5 },
    RB: { pace: 6, tackling: 4, stamina: 5 },
    GK: {},
  };
  for (const [k, v] of Object.entries(flavour[position] ?? {})) a[k as AbilityKey] += v as number;
  for (const k of ALL_ABILITIES) a[k] = clamp(Math.round(a[k]), 1, 99);
  return a;
}

/** Apply the 80 Free Points allocated by a new career player. */
export function applyFreePoints(abilities: Abilities, allocation: Partial<Record<AbilityKey, number>>, freePoints = 80): { abilities: Abilities; spent: number; error?: string } {
  const spent = Object.values(allocation).reduce((s, v) => s + (v ?? 0), 0);
  if (spent > freePoints) return { abilities, spent, error: `Allocation exceeds ${freePoints} free points (${spent} used).` };
  const out = { ...abilities };
  for (const [k, v] of Object.entries(allocation)) {
    if (!v || v < 0) continue;
    out[k as AbilityKey] = clamp((out[k as AbilityKey] ?? 50) + v, 1, 99);
  }
  return { abilities: out, spent };
}

/** Overall rating from abilities, position-weighted. */
export function calcOverall(abilities: Abilities, position: string): number {
  return overallFor({ abilities: abilities as unknown as Record<string, number>, position });
}

/** Recompute the OVR after training/ability points. */
export function applyAbilityPoint(abilities: Abilities, key: AbilityKey, amount = 1): Abilities {
  return { ...abilities, [key]: clamp((abilities[key] ?? 50) + amount, 1, 99) };
}

/** Add XP; returns ability points earned by crossing XP bars. */
export function addXp(state: { xp: number; xpToNextLevel: number; availableAbilityPoints: number; level: number }, gained: number, prog: ProgressionSystem): { pointsEarned: number; barsCrossed: number } {
  state.xp += Math.max(0, gained);
  let bars = 0;
  while (state.xp >= state.xpToNextLevel) {
    state.xp -= state.xpToNextLevel;
    bars++;
    state.level++;
    state.xpToNextLevel = Math.round(prog.matchXp.xpBarPerPoint * (1 + 0.12 * (state.level - 1)));
  }
  const pointsEarned = bars * prog.matchXp.abilityPointsPerBar;
  state.availableAbilityPoints += pointsEarned;
  return { pointsEarned, barsCrossed: bars };
}

/**
 * Daily training session (spec §3, rebalanced): training fills the XP bar but awards NO
 * ability point directly. Ability points come only from filling the XP bar
 * (10 days of training ≈ 1000 XP = 1 bar = 1 ability point at the default rate),
 * from match XP, or from TS tokens (10 TS = 1 ability point).
 */
export function trainingTick(player: { abilityState: { xp: number; xpToNextLevel: number; availableAbilityPoints: number; level: number }; abilities: Abilities; injury?: { daysRemaining: number } }, prog: ProgressionSystem, rng: RNG, intensity = 1): { points: number; xp: number; barsCrossed: number } {
  if (player.injury && player.injury.daysRemaining > 0) return { points: 0, xp: 0, barsCrossed: 0 };
  // ~100 XP per session at intensity 1 => a 1000 XP bar fills in ~10 training days.
  const xp = Math.round(96 * intensity + rng.int(0, 8));
  const res = addXp(player.abilityState, xp, prog);
  return { points: res.pointsEarned, xp, barsCrossed: res.barsCrossed };
}

/** TS tokens needed for one ability point (10 TS = 1 ability point). */
export const TS_PER_ABILITY_POINT = 10;

/** Convert TS tokens into ability points (10 TS -> 1 ability point). */
export function tsToAbilityPoints(tokens: number): { points: number; tokensLeft: number } {
  const points = Math.floor(Math.max(0, tokens) / TS_PER_ABILITY_POINT);
  return { points, tokensLeft: Math.max(0, tokens) - points * TS_PER_ABILITY_POINT };
}

/**
 * Goal / assist probability for the career player in one match.
 * Higher class => higher chance to be involved in a goal. A Legendary Class player is
 * involved (scores or assists) in almost every match.
 */
export function goalInvolvementChance(rating: number, position: string, classTier?: string): { goal: number; assist: number; involved: number } {
  const tier = classTier ?? classTierForRating(rating).name;
  const base: Record<string, number> = {
    'Rare Class': 0.16, 'Special Class': 0.26, 'Rising Star Class': 0.42, 'World Class': 0.66, 'Legendary Class': 0.88,
  };
  let goal = base[tier] ?? 0.2;
  // position shape: strikers score more, creators assist more
  const pos = position.toUpperCase();
  const atk = ['ST', 'CF', 'SS'].includes(pos);
  const wing = ['LW', 'RW', 'LM', 'RM'].includes(pos);
  const mid = ['CAM', 'CM'].includes(pos);
  const def = ['CB', 'LB', 'RB', 'CDM'].includes(pos);
  const gk = pos === 'GK';
  if (atk) goal *= 1.15;
  else if (wing) goal *= 1.0;
  else if (mid) goal *= 0.78;
  else if (def) goal *= 0.32;
  else if (gk) goal *= 0.04;
  goal = clamp(goal, 0.01, 0.97);
  let assist = goal * (atk ? 0.42 : wing ? 0.62 : mid ? 0.9 : def ? 0.5 : 0.3);
  if (tier === 'Legendary Class') {
    // legendary: involved in nearly every match - guarantee at least 0.9 combined
    const involved = Math.max(0.92, 1 - (1 - goal) * (1 - assist));
    goal = Math.min(0.97, Math.max(goal, involved * 0.62));
    assist = Math.min(0.95, Math.max(assist, involved - goal + 0.08));
  }
  return { goal, assist, involved: clamp(1 - (1 - goal) * (1 - assist), 0, 0.99) };
}

/** Class tier for a rating (uses the seed class table). */
export function classTierForRating(rating: number, tiers?: ClassTier[]): ClassTier {
  const list = tiers ?? DEFAULT_CLASS_TIERS;
  return list.find((t) => rating >= t.minRating && rating <= t.maxRating) ?? list[list.length - 1];
}

/** Default class tiers (mirrors the seed classTiers) - used by pure helpers without the seed. */
export const DEFAULT_CLASS_TIERS: ClassTier[] = [
  { name: 'Rare Class', minRating: 50, maxRating: 69, color: '#94a3b8' },
  { name: 'Special Class', minRating: 70, maxRating: 79, color: '#22c55e' },
  { name: 'Rising Star Class', minRating: 80, maxRating: 89, color: '#3b82f6' },
  { name: 'World Class', minRating: 90, maxRating: 95, color: '#a855f7' },
  { name: 'Legendary Class', minRating: 96, maxRating: 99, color: '#eab308' },
];

/** Class name for a rating (optionally prime-window aware). */
export function classNameForRating(rating: number, season?: number, primeStart?: number, primeEnd?: number, peakClass?: string, tiers?: ClassTier[]): string {
  const t = classTierForRating(rating, tiers);
  if (t.name === 'Legendary Class' && season !== undefined && primeStart !== undefined && primeEnd !== undefined) {
    if (season < primeStart || season > primeEnd) return peakClass && peakClass !== 'Legendary Class' ? peakClass : 'World Class';
  }
  return t.name;
}

/** Match XP (spec progressionSystem.matchXp). */
export function matchXpFor(result: 'W' | 'D' | 'L', goals: number, assists: number, cleanSheet: boolean, prog: ProgressionSystem): number {
  const m = prog.matchXp;
  const base = result === 'W' ? m.baseWinXp : result === 'D' ? m.baseDrawXp : m.baseLossXp;
  return base + goals * m.goalBonusXp + assists * m.assistBonusXp + (cleanSheet ? m.cleanSheetBonusXp : 0);
}

/* ------------------------------- Valuation -------------------------------- */
export function playerValueM(rating: number, age: number, potential: number): number {
  let base: number;
  if (rating >= 92) base = 95 + (rating - 92) * 14;
  else if (rating >= 85) base = 48 + (rating - 85) * 6.5;
  else if (rating >= 80) base = 22 + (rating - 80) * 5.2;
  else if (rating >= 75) base = 8 + (rating - 75) * 2.8;
  else if (rating >= 70) base = 3 + (rating - 70) * 1.0;
  else if (rating >= 65) base = 1 + (rating - 65) * 0.4;
  else base = 0.3 + (rating - 50) * 0.03;
  const ageFactor = age <= 21 ? 1.25 : age <= 25 ? 1.15 : age <= 29 ? 1.0 : age <= 31 ? 0.78 : age <= 33 ? 0.55 : age <= 35 ? 0.3 : 0.15;
  const potFactor = potential > rating ? 1 + Math.min(0.45, (potential - rating) * 0.03) : 1;
  // youth academy prospects have not proven themselves yet
  const youthFactor = age < 18 ? 0.72 : 1;
  return Math.max(0.1, Math.round(base * ageFactor * potFactor * youthFactor * 10) / 10);
}

export function wageKFor(rating: number, age: number): number {
  let w: number;
  if (rating >= 92) w = 380 + (rating - 92) * 30;
  else if (rating >= 85) w = 150 + (rating - 85) * 28;
  else if (rating >= 80) w = 70 + (rating - 80) * 14;
  else if (rating >= 75) w = 28 + (rating - 75) * 7;
  else if (rating >= 70) w = 12 + (rating - 70) * 2.6;
  else if (rating >= 65) w = 6 + (rating - 65) * 1.0;
  else w = 2 + (rating - 50) * 0.25;
  // academy / very young players earn a development wage
  if (age < 18) w *= 0.35;
  else if (age < 20) w *= 0.7;
  return Math.round(w * 10) / 10;
}

/* ------------------------------ NPC growth -------------------------------- */
/** Growth delta for one season (spec §5): bracket range + modifiers. */
export function npcSeasonGrowth(npc: Pick<NpcState, 'age' | 'rating' | 'potential' | 'form' | 'growthModifier' | 'injury' | 'seasonApps'>, brackets: ProgressionSystem['npcAutoGrowthByAge'], rng: RNG): { delta: number; phase: string; note: string } {
  const b = brackets.find((x) => npc.age >= x.minAge && npc.age <= x.maxAge) ?? brackets[brackets.length - 1];
  let delta = rng.int(b.minDelta, b.maxDelta);
  let note = b.phase;
  // Potential cap
  if (delta > 0 && npc.rating + delta > npc.potential) delta = Math.max(0, npc.potential - npc.rating);
  // Match experience: regulars grow slightly faster, bench players slower
  const apps = npc.seasonApps ?? 0;
  if (delta > 0 && apps >= 20) delta += 1;
  if (delta > 0 && apps < 5) delta -= 1;
  // Form bonus
  if (npc.form >= 7.4 && delta > 0) delta += 1;
  // Injury penalty
  if (npc.injury) delta -= 1;
  // growth modifier from training/mentoring
  if (npc.growthModifier && delta > 0) delta = Math.round(delta * clamp(npc.growthModifier, 0.5, 1.5));
  if (npc.age >= 33 && delta > 0) delta = Math.min(1, delta);
  return { delta, phase: b.phase, note };
}

/** Apply NPC season growth to rating + abilities. */
export function applyNpcGrowth(npc: NpcState, brackets: ProgressionSystem['npcAutoGrowthByAge'], rng: RNG): number {
  const { delta } = npcSeasonGrowth(npc, brackets, rng);
  if (delta === 0) return 0;
  npc.rating = clamp(npc.rating + delta, 40, 99);
  const keys = ALL_ABILITIES;
  const shifts = delta > 0 ? delta * 2 : delta * 2;
  let remaining = Math.abs(shifts);
  let guard = 0;
  while (remaining > 0 && guard++ < 50) {
    const k = keys[rng.int(0, keys.length - 1)];
    const cur = npc.abilities[k] ?? 50;
    const nv = clamp(cur + Math.sign(delta), 1, 99);
    if (nv !== cur) { npc.abilities[k] = nv; remaining--; }
  }
  return delta;
}

/** Auto-growth for a rising-star "peak window": Legendary only during prime window. */
export function classWithPrimeWindow(rating: number, season: number, primeStart: number, primeEnd: number, peakClass: string, tiers: ClassTier[]): string {
  const base = tiers.find((t) => rating >= t.minRating && rating <= t.maxRating)?.name ?? 'Rare Class';
  if (base === 'Legendary Class' && (season < primeStart || season > primeEnd)) return peakClass === 'Legendary Class' ? 'World Class' : 'World Class';
  if (season >= primeStart && season <= primeEnd && peakClass === 'Legendary Class' && rating >= 94) return 'Legendary Class';
  return base;
}

/** Convert a seed player into a live NPC state for the save. */
export function npcFromSeed(p: SeedPlayer, seasonStartYear: number, rng: RNG): NpcState {
  // The seed stores the age at the player's debut season; later seasons derive the current age.
  const ageNow = clamp(p.startingAge + Math.max(0, seasonStartYear - p.debutYear), 16, 42);
  const yearsSinceDebut = Math.max(0, seasonStartYear - p.debutYear);
  // approximate progression toward potential for later seasons
  const rating = p.debutYear === 2002 ? p.rating : Math.round(p.rating + Math.min(p.potential - p.rating, yearsSinceDebut * 1.2));
  return {
    id: p.id, name: p.name, age: ageNow, position: p.position, clubId: p.clubId, leagueId: p.leagueId,
    rating, potential: p.potential, class: p.class, peakClass: p.peakClass, declineStartAge: p.declineStartAge,
    primeStartYear: p.primeStartYear, primeEndYear: p.primeEndYear, abilities: { ...p.abilities },
    xp: p.xp, xpToNextLevel: p.xpToNextLevel, availableAbilityPoints: p.availableAbilityPoints,
    form: 6 + rng.float(0, 1.5), morale: 70 + rng.int(-10, 15), seasonGoals: 0, seasonAssists: 0, careerGoals: 0, careerAssists: 0,
    seasonApps: 0, valueM: playerValueM(rating, ageNow, p.potential), wageK: wageKFor(rating, ageNow), growthModifier: 1,
    debutYear: p.debutYear, isNewDebut: seasonStartYear === p.debutYear, awaySquad: p.awaySquad || undefined,
  };
}
