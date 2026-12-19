/* ============================================================================
 * New game factory + player creation (spec §2: Free Point 80 allocation,
 * custom profile, role selection).
 * ========================================================================== */
import type { Abilities, AbilityKey, ClubDef, GameMode, GameSave, ManagerState, NpcState, PlayerProfile, Position, SeedData } from './types';
import { applyFreePoints, baseAbilitiesFor, calcOverall, npcFromSeed, playerValueM } from './abilities';
import { RNG, SEASON_DAYS, uid, clamp, round1 } from './util';
import { generateSeason } from './calendar';
import { initFinance, recomputeWageBill } from './economy';
import { FORMATION_IDS } from './constants';
import { buildAutoLineup } from './lineup';
import { generateCustomClub } from './season';
import { addNews } from './media';
import { assignAgentForCareer, careerClass, initAcademy, initAgent } from './career';
import { toFuturePlayer } from './pool';

export interface NewGameOptions {
  mode: GameMode;
  ownerId: string;
  seed: SeedData;
  /** Club id for club / career_club modes, or the player's starting club in career mode */
  clubId: string;
  player?: PlayerProfile;
  /** Free point allocation (total must be <= 80) */
  allocation?: Partial<Record<AbilityKey, number>>;
  /** Optional custom club (career_club mode) */
  customClub?: { name: string; leagueId: string; colors?: [string, string] };
  seedValue?: number;
}

export function defaultAllocation(position: Position): Partial<Record<AbilityKey, number>> {
  const map: Partial<Record<Position, Partial<Record<AbilityKey, number>>>> = {
    ST: { shooting: 20, pace: 15, positioning: 15, short_passing: 10, heading: 5, long_shots: 5, penalties: 10 },
    CF: { shooting: 20, positioning: 15, heading: 10, short_passing: 12, strength: 8, pace: 8, penalties: 7 },
    LW: { pace: 20, dribbling: 20, shooting: 14, positioning: 10, short_passing: 8, stamina: 8 },
    RW: { pace: 20, dribbling: 20, shooting: 14, positioning: 10, short_passing: 8, stamina: 8 },
    CAM: { short_passing: 18, vision: 16, creativity: 16, dribbling: 12, shooting: 8, long_shots: 6, penalties: 4 },
    CM: { short_passing: 18, vision: 14, stamina: 14, long_passing: 12, tackling: 8, long_shots: 8, penalties: 6 },
    CDM: { tackling: 18, interceptions: 18, stamina: 14, defending: 12, short_passing: 10, strength: 8 },
    CB: { defending: 20, heading: 16, tackling: 14, strength: 12, interceptions: 10, pace: 8 },
    LB: { pace: 16, tackling: 14, stamina: 14, defending: 12, short_passing: 12, long_passing: 6, dribbling: 6 },
    RB: { pace: 16, tackling: 14, stamina: 14, defending: 12, short_passing: 12, long_passing: 6, dribbling: 6 },
    GK: { gk_diving: 20, gk_reflexes: 20, gk_handling: 16, gk_arm_movement: 14, positioning: 6, long_passing: 4 },
    SS: { shooting: 20, positioning: 15, pace: 15, short_passing: 10, dribbling: 10, long_shots: 5, penalties: 5 },
  };
  return map[position] ?? map.ST!;
}

export function allocateFor(position: Position, budget = 80, custom?: Partial<Record<AbilityKey, number>>): { allocation: Partial<Record<AbilityKey, number>>; total: number } {
  const target = custom ?? defaultAllocation(position);
  let total = Object.values(target).reduce((s, v) => s + (v ?? 0), 0);
  const out = { ...target };
  // trim/pad to exact budget
  const keys = Object.keys(out) as AbilityKey[];
  let i = 0;
  while (total > budget && keys.length) {
    const k = keys[i % keys.length];
    if ((out[k] ?? 0) > 0) { out[k] = (out[k] ?? 0) - 1; total--; }
    i++;
  }
  while (total < budget && keys.length) { const k = keys[i % keys.length]; out[k] = (out[k] ?? 0) + 1; total++; i++; }
  return { allocation: out, total };
}

export function createSave(opts: NewGameOptions): GameSave {
  const { mode, player, ownerId } = opts;
  let { seed, clubId } = opts;
  const rng = new RNG(opts.seedValue ?? hashSeed(ownerId + mode + clubId + (player?.name ?? '')));
  const season = 2002;
  let club = seed.clubs.find((c) => c.id === clubId) ?? seed.clubs[0];

  // NPCs: seed players who have already debuted become live NPC states; players with a
  // later debutYear wait in the future pool (hidden until their debut season, v5).
  const npc: Record<string, NpcState> = {};
  const futurePool = [];
  for (const sp of seed.players) {
    if (sp.debutYear > season) futurePool.push(toFuturePlayer(sp));
    else npc[sp.id] = npcFromSeed(sp, season, rng);
  }

  // Optional custom club (career_club mode): generated squad injected into the club's league
  let customClubDef: ClubDef | undefined;
  let replacedClubId: string | undefined;
  if (opts.customClub && mode === 'career_club') {
    const custom = generateCustomClub(seed, opts.customClub.name, opts.customClub.leagueId, rng);
    const customDef: ClubDef = { id: custom.clubId, name: opts.customClub.name, leagueId: opts.customClub.leagueId, strength: Math.round(custom.squad.slice(0, 11).reduce((s, p) => s + p.rating, 0) / 11), reputation: 60, budgetM: 30, stadiumCapacity: 28000, ticketPrice: 28, colors: opts.customClub.colors ?? ['#0ea5e9', '#ffffff'], isTopClub: false, squadIds: custom.squad.map((p) => p.id), isGenerated: true };
    // Replace the weakest club of that league to keep the league size intact.
    const leagueClubs = seed.clubs.filter((c) => c.leagueId === opts.customClub!.leagueId).sort((a, b) => a.strength - b.strength);
    const drop = leagueClubs[0];
    replacedClubId = drop?.id;
    // Local copy of the seed for this save: custom club in, dropped club out, its players
    // re-assigned to the custom club so the league keeps a full player pool.
    const clubs = seed.clubs.filter((c) => c.id !== custom.clubId && c.id !== drop?.id).concat([customDef]);
    const players = drop ? seed.players.map((p) => (p.clubId === drop.id ? { ...p, clubId: custom.clubId, club: customDef.name, leagueId: customDef.leagueId } : p)) : seed.players;
    seed = { ...seed, clubs, players };
    // re-home the future pool entries of the replaced club too
    if (drop) for (const f of futurePool) if (f.clubId === drop.id) { f.clubId = custom.clubId; f.leagueId = customDef.leagueId; }
    for (const p of custom.squad) npc[p.id] = p;
    customClubDef = customDef;
    clubId = custom.clubId;
    club = customDef;
  }

  const { fixtures, competitions } = generateSeason(seed, season, rng);

  const save: GameSave = {
    id: uid('SAVE'), ownerId, mode, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), schemaVersion: 3,
    currentDate: '2002-07-01', dayIndex: 0, season, currentYear: season, seasonPhase: 'pre_season', currentSeasonIndex: 0,
    npc, futurePool, newDebutIds: [], contracts: {}, transfers: [], fixtures, competitions, social: [], news: [], interviews: [],
    skipLog: [], stopTriggers: [], injuries: [], tsTokens: 12, tsShopPurchases: [], achievements: [], history: [],
    settings: { language: 'en', autoStop: true, sound: false }, seededFrom: `seed v${seed.version}`,
    ...(customClubDef ? { customClub: customClubDef, replacedClubId } : {}),
  };

  if (mode === 'career' || mode === 'career_club') {
    if (!player) throw new Error('Player profile is required for career modes.');
    const abilities = buildCareerAbilities(player.position, rng, opts.allocation);
    const rating = calcOverall(abilities, player.position);
    save.player = {
      profile: { ...player },
      abilities,
      abilityState: { xp: 0, xpToNextLevel: 1000, level: 1, availableAbilityPoints: 0 },
      skills: { levels: {}, progress: {} },
      clubId: club.id, leagueId: club.leagueId, jerseyNumber: player.jerseyNumber,
      morale: 72, fitness: 100, form: 6.5, fame: 5, followers: 1200, fans: 500, reputation: 30, trustManager: 55, teamChemistry: 65, sponsorInterest: 10,
      goals: 0, assists: 0, apps: 0, cleanSheets: 0, ratingSum: 0, seasonGoals: 0, seasonAssists: 0, seasonApps: 0,
      careerGoals: 0, careerAssists: 0, careerApps: 0, ballonDOrs: 0, yellowCards: 0, redCards: 0,
      valueM: playerValueM(rating, player.age, Math.min(99, rating + 12)),
      isCareerPlayer: true,
      freePointAllocation: opts.allocation ?? {},
    };
    // Register the career player as an NPC-like squad entry? Keep separate; squad list adds them.
    save.player.contract = { playerId: 'CAREER', clubId: club.id, wageK: Math.round(2 + rating * 0.08), lengthYears: 3, goalBonusK: 5, signingFeeK: 0, releaseClauseM: 5, startSeason: season, endSeason: season + 3 };

    // ---- career systems: academy, class tier, agent ----
    // A 16-17 year old starts in the youth academy (youth league); a strong prospect is
    // called up to the first team at 17. Older starters go straight into the first team.
    save.academy = initAcademy(player.age);
    save.player.class = '';
    save.player.class = careerClass(save, seed);
    const agentDef = assignAgentForCareer(save, seed, rng);
    save.agent = initAgent(agentDef.id);
    if (save.academy.active) {
      // youth scholarship contract until the first-team call-up
      save.player.contract = { playerId: 'CAREER', clubId: club.id, wageK: 1, lengthYears: 2, goalBonusK: 0, signingFeeK: 0, releaseClauseM: 0, startSeason: season, endSeason: season + 2 };
      addNews(save, { category: 'academy', title: `${player.name} joins the ${club.name} youth academy`, body: `The ${player.age}-year-old ${player.position} has signed a youth scholarship and will start in the U19 academy league. Impress the coaches and the first team will call at 17.` });
    }
    addNews(save, { category: 'transfer', title: `${agentDef.name} signs ${player.name}`, body: `Agent ${agentDef.name} (${agentDef.tier} tier, power ${agentDef.power}) will represent the ${player.age}-year-old. ${agentDef.style}` });
    save.stopTriggers.push({ id: uid('ST'), day: 0, kind: 'career_intro', title: `Welcome, ${player.name}`, body: save.academy.active ? `You start in the ${club.name} youth academy (U19 league). A strong 16-year-old season earns a first-team call-up at 17.` : `You join the ${club.name} first team. Your agent ${agentDef.name} is already working on your future.`, refId: agentDef.id });
  }

  if (mode === 'club' || mode === 'career_club') {
    const finance = initFinance(club, npc);
    recomputeWageBill(finance, club.id, npc);
    save.finance = finance;
    save.manager = {
      clubId: club.id, formation: '4-3-3', tactics: { mentality: 'Balanced', pressing: 'Medium', tempo: 'Normal' },
      lineup: [], transferBudgetM: club.budgetM, wageBudgetK: Math.round(finance.wageBillM * 1000 / 52 * 1.25),
      academyLevel: 1, youthPromotionCooldown: 0,
    };
    save.manager.lineup = buildAutoLineup(seed, save.manager.formation, club.id, npc, save.player);
    addNews(save, { category: 'club', title: `${club.name} appoint new manager`, body: `The board have handed the keys to a new manager. Objective: ${club.isTopClub ? 'win trophies and challenge for the title' : 'build the club into a European force'}.` });
  } else if (mode === 'career') {
    // Career mode has no club ownership, but the player still plays in the club's XI: keep a light manager object for match day.
    save.manager = { clubId: club.id, formation: '4-3-3', tactics: { mentality: 'Balanced', pressing: 'Medium', tempo: 'Normal' }, lineup: [], transferBudgetM: 0, wageBudgetK: 0, academyLevel: 1, youthPromotionCooldown: 0 };
    save.manager.lineup = buildAutoLineup(seed, save.manager.formation, club.id, npc, save.player);
  }

  // initial media
  addNews(save, { category: 'season', title: `2002-03 season kicks off`, body: `${seed.meta.title}. ${seed.clubs.length} clubs across ${seed.leagues.length} leagues in two tiers begin the journey; ${futurePool.length} future stars wait for their debut year.` });
  save.social.push({ id: uid('S'), day: 0, kind: 'headline', author: 'European Football Simulator', text: 'Welcome to the 2002-03 season. The road to glory starts now.', likes: 120, tone: 'positive' });
  return save;
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function buildCareerAbilities(position: Position, rng: RNG, allocation?: Partial<Record<AbilityKey, number>>): Abilities {
  const base = baseAbilitiesFor(position, rng);
  const alloc = allocation && Object.values(allocation).some((v) => (v ?? 0) > 0) ? allocation : allocateFor(position, 80).allocation;
  const { abilities } = applyFreePoints(base, alloc, 80);
  return abilities;
}

/** Describe a mode in a sentence. */
export function modeDescription(mode: GameMode): string {
  return mode === 'career' ? 'Career Mode (Player Life)' : mode === 'club' ? 'Club Mode (Club Manager)' : 'Career Club Mode (Player + Club Owner)';
}

export const FORMATIONS_LIST = FORMATION_IDS;
