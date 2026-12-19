/* ============================================================================
 * Skill system: 30 exclusive skills, level 1-10, daily training progress and
 * TS Token instant upgrades (spec §8).
 * ========================================================================== */
import type { PlayerSkills, Position, SeedData, SkillDef } from './types';
import { SKILL_CATEGORIES } from './constants';
import { RNG, clamp } from './util';

export const SKILL_MAX_LEVEL = 10;
/** Training progress needed per level. */
export const SKILL_PROGRESS_PER_LEVEL = 100;

export function emptySkills(): PlayerSkills {
  return { levels: {}, progress: {} };
}

export function availableSkillsFor(seed: SeedData, position: Position): SkillDef[] {
  const pos = position === 'SS' ? 'ST' : position;
  return seed.skills.filter((s) => s.positions.includes(pos as Position) || s.positions.includes(position));
}

export function skillLevel(skills: PlayerSkills, id: string): number {
  return skills.levels[id] ?? 0;
}

/** Instant upgrade with TS Tokens: cost = 1 token per level gained (L1..L10). */
export function tsTokenUpgradeCost(currentLevel: number): number {
  if (currentLevel >= SKILL_MAX_LEVEL) return 0;
  return 1;
}

/** Daily skill training: a skill at level >= 1 gains progress; level 0 needs a TS token to unlock or a coach session. */
export function trainSkillDaily(skills: PlayerSkills, skillId: string, amount: number, position: Position, skill: SkillDef | undefined): { progress: number; leveledUp: boolean; newLevel: number } {
  const cur = skills.levels[skillId] ?? 0;
  if (!skill || !skill.positions.includes(position)) return { progress: 0, leveledUp: false, newLevel: cur };
  if (cur >= SKILL_MAX_LEVEL) return { progress: 100, leveledUp: false, newLevel: cur };
  // position affinity bonus: core position 100%, others 65%
  const p = (skills.progress[skillId] ?? 0) + amount;
  if (p >= SKILL_PROGRESS_PER_LEVEL) {
    const newLevel = Math.min(SKILL_MAX_LEVEL, cur + 1);
    skills.levels[skillId] = newLevel;
    skills.progress[skillId] = Math.max(0, p - SKILL_PROGRESS_PER_LEVEL);
    return { progress: skills.progress[skillId], leveledUp: true, newLevel };
  }
  skills.progress[skillId] = p;
  return { progress: p, leveledUp: false, newLevel: cur };
}

/** TS token instant upgrade: raises skill by 1 level (max 10). */
export function upgradeSkillWithToken(skills: PlayerSkills, skillId: string, tokens: number): { ok: boolean; tokensLeft: number; newLevel: number; message: string } {
  const cur = skills.levels[skillId] ?? 0;
  if (cur >= SKILL_MAX_LEVEL) return { ok: false, tokensLeft: tokens, newLevel: cur, message: 'Skill already at max level (10).' };
  const cost = tsTokenUpgradeCost(cur);
  if (tokens < cost) return { ok: false, tokensLeft: tokens, newLevel: cur, message: `Need ${cost} TS token(s).` };
  skills.levels[skillId] = cur + 1;
  skills.progress[skillId] = 0;
  return { ok: true, tokensLeft: tokens - cost, newLevel: cur + 1, message: `Upgraded to level ${cur + 1}.` };
}

/** Bonus multiplier applied to the primary ability when a skill is used. */
export function skillBonusPct(level: number): number {
  return level <= 0 ? 0 : Math.round(level * 1.6 * 10) / 10; // L10 = +16%
}

/** Group skills by category for the UI. */
export function groupSkills(skills: SkillDef[]): { category: string; skills: SkillDef[] }[] {
  return SKILL_CATEGORIES.map((category) => ({ category, skills: skills.filter((s) => s.category === category) }));
}

/** Random training focus per day: returns the skill that progresses. */
export function pickDailySkillFocus(skills: PlayerSkills, available: SkillDef[], rng: RNG): SkillDef | null {
  const owned = available.filter((s) => (skills.levels[s.id] ?? 0) > 0 && (skills.levels[s.id] ?? 0) < SKILL_MAX_LEVEL);
  const pool = owned.length ? owned : available.filter((s) => (skills.levels[s.id] ?? 0) < SKILL_MAX_LEVEL);
  if (!pool.length) return null;
  return rng.pick(pool);
}

export function validateSkills(seed: SeedData): { ok: boolean; count: number; errors: string[] } {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const s of seed.skills) {
    if (ids.has(s.id)) errors.push(`Duplicate skill id ${s.id}`);
    ids.add(s.id);
    if (s.maxLevel !== 10) errors.push(`Skill ${s.id} maxLevel != 10`);
  }
  const byCat: Record<string, number> = {};
  for (const s of seed.skills) byCat[s.category] = (byCat[s.category] ?? 0) + 1;
  const expected: Record<string, number> = { 'Dribbling & Control': 10, 'Shooting & Finishing': 7, 'Passing & Creation': 7, 'Physical, Defense & Leadership': 6 };
  for (const [c, n] of Object.entries(expected)) if (byCat[c] !== n) errors.push(`Category ${c}: expected ${n} skills, found ${byCat[c] ?? 0}`);
  if (seed.skills.length !== 30) errors.push(`Expected 30 skills, found ${seed.skills.length}`);
  return { ok: errors.length === 0, count: seed.skills.length, errors };
}

export function clampLevel(l: number): number { return clamp(Math.round(l), 0, SKILL_MAX_LEVEL); }
