/* ============================================================================
 * Season rollover: final standings, promotion/relegation, European cups,
 * finance report, awards, NPC aging + auto-growth, contracts, academy.
 * ========================================================================== */
import type { GameSave, LeagueTableRow, NpcState, SeedData, SeasonHistory } from './types';
import { RNG, clamp, round1, uid } from './util';
import { applyNpcGrowth, classWithPrimeWindow, npcFromSeed, playerValueM, wageKFor } from './abilities';
import { leagueFormatForYear, leagueTeamCountFor, leagueById } from './constants';
import { generateSeason, leagueTeamsForSeason, sortTable, euroSlotForPosition, DOMESTIC_CUP, EURO_COMP_IDS } from './calendar';
import { recomputeWageBill, seasonFinanceReport } from './economy';
import { addNews, pushSocial } from './media';
import { buildAutoLineup } from './lineup';
import { generateCareerOffers, refreshAgentForCareer, refreshCareerClass, tickAcademy } from './career';
import { clearNewDebutFlags, promoteFuturePlayers } from './pool';
import { dealOffersFor } from './economy';

export interface SeasonEndReport {
  season: number;
  leaguePosition: number;
  leaguePoints: number;
  trophies: string[];
  promotion?: boolean;
  relegated?: boolean;
  finance?: { tvM: number; prizeM: number; jerseyM: number; sponsorM: number; tvLiveM: number; marketM: number; totalM: number };
  player?: { goals: number; assists: number; apps: number; avgRating: number; awards: string[] };
  npcGrowth: { name: string; age: number; delta: number; rating: number }[];
  youthPromoted: string[];
  headlines: string[];
}

export function finalLeagueTable(save: GameSave, leagueId: string): LeagueTableRow[] {
  const comp = save.competitions.find((c) => c.id === leagueId);
  if (!comp?.table) return [];
  return sortTable(comp.table);
}

/** Complete the season: everything that happens on June 30. */
export function endSeason(save: GameSave, seed: SeedData, rng: RNG): SeasonEndReport {
  const myClubId = save.manager?.clubId ?? save.player?.clubId ?? '';
  const myClub = seed.clubs.find((c) => c.id === myClubId);
  const leagueId = myClub?.leagueId ?? 'PL';
  const league = seed.leagues.find((l) => l.id === leagueId)!;
  const fmt = leagueFormatForYear(league, save.season);
  const table = finalLeagueTable(save, leagueId);
  const pos = Math.max(1, table.findIndex((r) => r.clubId === myClubId) + 1);
  const myRow = table.find((r) => r.clubId === myClubId);
  const headlines: string[] = [];

  // ---- trophies from finished competitions ----
  const trophies: string[] = [];
  for (const comp of save.competitions) {
    if (comp.winnerClubId === myClubId) trophies.push(comp.name);
    if (comp.type === 'league' && comp.table && comp.id !== leagueId) {
      const winner = sortTable(comp.table)[0];
      if (winner && winner.clubId === myClubId) trophies.push(comp.name);
    }
  }
  // league title from table (covers the managed league)
  if (table[0]?.clubId === myClubId && !trophies.includes(league.name)) trophies.push(league.name);

  // ---- promotion / relegation between partner divisions (v5 two-tier pyramid) ----
  const relegated = pos > table.length - fmt.relegation;
  let promotion = false;
  let newLeagueId = leagueId;
  const feeder = league.relegationLeagueId ? leagueById(league.relegationLeagueId) : undefined;
  const parent = league.partnerId ? leagueById(league.partnerId) : undefined;
  if (relegated && feeder) {
    newLeagueId = feeder.id;
    headlines.push(`${myClub?.name} relegated from the ${league.name} after finishing ${pos}${ordinal(pos)}.`);
  } else if (feeder && !relegated) {
    // top tier: swap with the feeder division's best clubs (relegated from here go down, promoted come up)
    const feederTable = finalLeagueTable(save, feeder.id);
    const up = feederTable.slice(0, feeder.promotionSlots).map((r) => r.clubId);
    const down = table.slice(table.length - fmt.relegation).map((r) => r.clubId);
    for (const id of up) { const c = seed.clubs.find((x) => x.id === id); if (c) c.leagueId = league.id; }
    for (const id of down) { const c = seed.clubs.find((x) => x.id === id); if (c) c.leagueId = feeder.id; }
    if (up.includes(myClubId)) { promotion = true; newLeagueId = league.id; }
  } else if (league.tier === 2 && parent && pos <= league.promotionSlots) {
    // the managed club finished in a promotion place of a tier-2 division
    promotion = true;
    newLeagueId = parent.id;
    headlines.push(`${myClub?.name} win promotion to the ${parent.name}!`);
  } else if (league.tier === 2 && parent) {
    // parent division's bottom clubs drop into this feeder division
    const parentTable = finalLeagueTable(save, parent.id);
    const pfmt = leagueFormatForYear(parent, save.season);
    const down = parentTable.slice(parentTable.length - pfmt.relegation).map((r) => r.clubId);
    const up = table.slice(0, league.promotionSlots).map((r) => r.clubId);
    for (const id of down) { const c = seed.clubs.find((x) => x.id === id); if (c) c.leagueId = league.id; }
    for (const id of up) { const c = seed.clubs.find((x) => x.id === id); if (c) c.leagueId = parent.id; }
  }
  if (myClub && newLeagueId !== leagueId) {
    myClub.leagueId = newLeagueId;
    if (save.player) save.player.leagueId = newLeagueId;
    if (save.manager) save.manager.clubId = myClubId;
    const nl = leagueById(newLeagueId);
    headlines.push(`${myClub.name} will play in the ${nl?.name ?? newLeagueId} next season.`);
  }

  // ---- finance report ----
  let finance: SeasonEndReport['finance'];
  if (save.finance && myClub) {
    const rep = seasonFinanceReport(seed, save.finance, myClubId, table, leagueId);
    finance = rep;
    save.finance.transferSpendM = 0; save.finance.transferRevenueM = 0; save.finance.tvRevenueM = 0; save.finance.ticketRevenueM = 0; save.finance.jerseyRevenueM = 0; save.finance.prizeRevenueM = 0;
    save.finance.sponsorRevenueM = 0; save.finance.tvLiveRevenueM = 0; save.finance.marketRevenueM = 0;
    recomputeWageBill(save.finance, myClubId, save.npc);
    headlines.push(`Season finance: TV ${gbpM(rep.tvM)}, prize ${gbpM(rep.prizeM)}, jersey ${gbpM(rep.jerseyM)}, sponsor ${gbpM(rep.sponsorM)}, live TV ${gbpM(rep.tvLiveM)}, market ${gbpM(rep.marketM)} — total ${gbpM(rep.totalM)}.`);
  }

  // ---- player season review ----
  let playerRep: SeasonEndReport['player'];
  const p = save.player;
  if (p) {
    const avg = p.seasonApps ? Math.round((p.ratingSum / p.seasonApps) * 10) / 10 : 0;
    const awards: string[] = [];
    const topScorer = Object.values(save.npc).every((n) => n.seasonGoals < p.seasonGoals) && p.seasonGoals > 0;
    if (topScorer) awards.push(`Golden Boot (${p.seasonGoals} goals)`);
    if (avg >= 7.8 && p.seasonApps >= 15) awards.push('Player of the Season');
    if (avg >= 7.9 && p.seasonApps >= 15 && p.fame >= 70) { p.ballonDOrs++; awards.push(`Ballon d'Or #${p.ballonDOrs}`); }
    playerRep = { goals: p.seasonGoals, assists: p.seasonAssists, apps: p.seasonApps, avgRating: avg, awards };
    // season free ability points
    const freePts = seed.progression.freeAbilityPointsPerSeason;
    p.abilityState.availableAbilityPoints += freePts;
    awards.push(`${freePts} free ability points granted`);
    // age + decline
    p.profile.age += 1;
    const ovr = Math.round(Object.values(p.abilities).reduce((s, v) => s + v, 0) / Object.keys(p.abilities).length);
    if (p.profile.age >= 33) {
      const drop = rng.int(1, 2);
      const keys: (keyof typeof p.abilities)[] = ['pace', 'stamina', 'strength'];
      for (let i = 0; i < drop; i++) { const k = rng.pick(keys); p.abilities[k] = clamp(p.abilities[k] - 1, 1, 99); }
      awards.push(`Age decline: -${drop} physical (age ${p.profile.age})`);
    } else if (p.profile.age <= 29 && ovr < p.abilityState.level + 75) {
      // natural young-player growth on core attributes
      const keys: (keyof typeof p.abilities)[] = ['shooting', 'pace', 'positioning', 'short_passing', 'dribbling'];
      const k = rng.pick(keys);
      p.abilities[k] = clamp(p.abilities[k] + 1, 1, 99);
    }
    p.valueM = playerValueM(ovr, p.profile.age, Math.min(99, ovr + 10));
    // contract
    if (p.contract) {
      p.contract.endSeason = p.contract.startSeason + p.contract.lengthYears;
      if (p.contract.endSeason <= save.season) {
        headlines.push(`${p.profile.name}'s contract has expired — renew it in Transfers.`);
        save.stopTriggers.push({ id: uid('ST'), day: save.dayIndex, kind: 'contract', title: 'Contract expired', body: `${p.profile.name}'s deal has run out.` });
      }
    }
    playerRep.awards = awards;
    p.seasonGoals = 0; p.seasonAssists = 0; p.seasonApps = 0; p.ratingSum = 0; p.cleanSheets = 0;
    p.fitness = 100;
    if (p.injury) { p.injury.daysRemaining = 0; p.injury = undefined; }

    // ---- career: class refresh, academy progress, agent offers at the season end ----
    if (save.academy?.active) {
      // a prospect who is 17+ and good enough gets the call-up at the season break
      const wasActive = save.academy.active;
      const called = tickAcademy(save, seed, rng);
      if (called && wasActive) {
        headlines.push(`${p.profile.name} has been promoted from the academy to the first team!`);
        save.stopTriggers.push({ id: uid('ST'), day: save.dayIndex, kind: 'promotion', title: 'First-team call-up!', body: `${p.profile.name} steps up from the U19 academy.` });
      }
    }
    const cls = refreshCareerClass(save, seed);
    if (cls.changed) headlines.push(`${p.profile.name} is now ${cls.cls}.`);
    if (save.agent) {
      refreshAgentForCareer(save, seed, rng);
      // offers arrive at the season end when the player has performed
      const offers = save.academy?.active ? [] : generateCareerOffers(save, seed, rng, 'season_end');
      for (const o of offers) {
        const buyer = seed.clubs.find((c) => c.id === o.toClubId)?.name ?? 'Club';
        headlines.push(`${buyer} have bid £${o.feeM}m for ${p.profile.name} (£${o.wageK}k/week).`);
      }
      if (offers.length) {
        save.stopTriggers.push({ id: uid('ST'), day: save.dayIndex, kind: 'career_offer', title: `${offers.length} transfer offer(s) for ${p.profile.name}`, body: offers.map((o) => `${seed.clubs.find((c) => c.id === o.toClubId)?.name ?? 'Club'}: £${o.feeM}m, £${o.wageK}k/wk`).join(' · '), refId: offers[0].id });
      }
    }
  }

  // ---- season history row (club modes record the manager's season; career modes add player stats) ----
  if (save.manager || save.player) {
    save.history.push({
      season: save.season, clubId: myClubId, leagueId, leaguePosition: pos, leaguePoints: myRow?.points ?? 0,
      goals: playerRep?.goals ?? 0, assists: playerRep?.assists ?? 0, apps: playerRep?.apps ?? 0, avgRating: playerRep?.avgRating ?? 0,
      trophies, playerOfSeason: !!playerRep?.awards.includes('Player of the Season'),
    });
  }

  // ---- NPC aging + growth (spec §5) ----
  const npcGrowth: SeasonEndReport['npcGrowth'] = [];
  const mySquad = Object.values(save.npc).filter((n) => n.clubId === myClubId);
  for (const n of Object.values(save.npc)) {
    n.age += 1;
    const { delta } = npcGrowthFor(n, seed, rng);
    if (delta !== 0) applyNpcGrowth(n, seed.progression.npcAutoGrowthByAge, rng);
    n.class = classWithPrimeWindow(n.rating, save.season, n.primeStartYear, n.primeEndYear, n.peakClass, seed.classTiers);
    n.valueM = playerValueM(n.rating, n.age, n.potential);
    n.wageK = wageKFor(n.rating, n.age);
    n.seasonGoals = 0; n.seasonAssists = 0; n.seasonApps = 0;
    n.form = round1(5.5 + rng.float(0, 2.5));
    if (n.injury) n.injury = undefined;
    if (mySquad.includes(n) && (delta !== 0 || n.age >= 30)) npcGrowth.push({ name: n.name, age: n.age, delta, rating: n.rating });
  }
  // retire NPCs over 40
  for (const n of Object.values(save.npc)) if (n.age > 40 && n.clubId !== myClubId) { /* kept for squad stability, value ~0 */ n.valueM = 0.1; }

  // ---- youth academy (club modes): promote 1-2 graduates ----
  const youthPromoted: string[] = [];
  if (save.manager && (save.mode === 'club' || save.mode === 'career_club')) {
    const grads = promoteYouth(save, seed, rng, save.manager.academyLevel);
    youthPromoted.push(...grads);
    if (grads.length) headlines.push(`Youth academy promoted: ${grads.join(', ')}.`);
    save.manager.academyLevel = Math.min(5, save.manager.academyLevel + (rng.chance(0.5) ? 1 : 0));
  }

  // ---- reset season state for the next season ----
  save.season += 1;
  save.currentYear = save.season;
  save.currentSeasonIndex += 1;
  save.dayIndex = 0;
  save.currentDate = `${save.season}-07-01`;
  save.seasonPhase = 'pre_season';

  // ---- v5: clear NEW DEBUT badges, introduce players whose debutYear has arrived ----
  clearNewDebutFlags(save);
  const debuted = promoteFuturePlayers(save, save.season, rng);
  if (debuted.length) {
    const names = debuted.slice(0, 6).map((n) => n.name).join(', ');
    headlines.push(`${debuted.length} new debut(s) in ${save.season}: ${names}${debuted.length > 6 ? ', …' : ''}.`);
    addNews(save, { category: 'season', title: `${debuted.length} players make their debut in ${save.season}`, body: `${debuted.slice(0, 12).map((n) => `${n.name} (${n.position}, ${n.age})`).join(', ')}${debuted.length > 12 ? ` and ${debuted.length - 12} more` : ''} enter the league.` });
    save.stopTriggers.push({ id: uid('ST'), day: 0, kind: 'new_debut', title: `${debuted.length} NEW DEBUT${debuted.length > 1 ? 'S' : ''} in ${save.season}`, body: debuted.slice(0, 10).map((n) => `${n.name} — ${n.position}, ${n.age} yrs, OVR ${n.rating} (${seed.clubs.find((c) => c.id === n.clubId)?.name ?? n.leagueId})`).join(' · '), refId: debuted[0].id });
  }
  // refresh the club's deal offers for the new season (not auto-signed)
  if (save.finance && myClub) save.finance.dealSeason = save.season;
  const next = generateSeason(seed, save.season, rng);
  save.fixtures = next.fixtures;
  save.competitions = next.competitions;
  save.transfers = save.transfers.filter((t) => t.status === 'pending');
  const keptTriggers = save.stopTriggers.filter((t) => t.kind === 'career_offer' || t.kind === 'promotion' || t.kind === 'contract' || t.kind === 'new_debut');
  save.stopTriggers = keptTriggers;
  save.interviews = save.interviews.filter((i) => i.resolved);
  // career: reset per-season academy counters, keep only fresh offers
  if (save.academy) { save.academy.apps = 0; save.academy.goals = 0; save.academy.assists = 0; }
  if (save.careerOffers) save.careerOffers = save.careerOffers.filter((o) => o.status === 'pending').slice(0, 12);
  if (save.manager) {
    save.manager.lineup = buildAutoLineup(seed, save.manager.formation, myClubId, save.npc, save.player);
    save.manager.transferBudgetM = round1((save.finance?.balanceM ?? 0) * 0.6);
  }
  void dealOffersFor; void leagueTeamCountFor;
  addNews(save, { category: 'season', title: `${save.season}-${String((save.season + 1) % 100).padStart(2, '0')} season begins`, body: headlines.join(' ') || 'A new campaign kicks off.' });
  pushSocial(save, { kind: 'headline', author: 'European Football Simulator', text: `New season, new dreams. ${save.season}-${String((save.season + 1) % 100).padStart(2, '0')} is here!`, tone: 'positive', likes: 200 });
  return { season: save.season - 1, leaguePosition: pos, leaguePoints: myRow?.points ?? 0, trophies, promotion, relegated, finance, player: playerRep, npcGrowth, youthPromoted, headlines };
}

function npcGrowthFor(n: NpcState, seed: SeedData, rng: RNG): { delta: number; phase: string } {
  const b = seed.progression.npcAutoGrowthByAge.find((x) => n.age >= x.minAge && n.age <= x.maxAge) ?? seed.progression.npcAutoGrowthByAge[seed.progression.npcAutoGrowthByAge.length - 1];
  let delta = rng.int(b.minDelta, b.maxDelta);
  if (delta > 0 && n.rating + delta > n.potential) delta = Math.max(0, n.potential - n.rating);
  if (delta > 0 && n.seasonApps >= 20) delta += 1;
  if (delta > 0 && n.seasonApps < 5) delta -= 1;
  if (n.form >= 7.4 && delta > 0) delta += 1;
  if (delta > 0 && n.growthModifier) delta = Math.round(delta * clamp(n.growthModifier, 0.5, 1.5));
  if (n.age >= 33 && delta > 0) delta = Math.min(1, delta);
  return { delta, phase: b.phase };
}

function gbpM(m: number): string { return `£${m.toFixed(1)}m`; }
function ordinal(n: number): string { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return s[(v - 20) % 10] || s[v] || s[0]; }

/** Generate 1-2 youth academy graduates for the managed club. */
export function promoteYouth(save: GameSave, seed: SeedData, rng: RNG, academyLevel: number): string[] {
  const myClubId = save.manager?.clubId;
  const club = seed.clubs.find((c) => c.id === myClubId);
  if (!club) return [];
  const n = academyLevel >= 3 ? 2 : 1;
  const names = ['Leo', 'Mateo', 'Kai', 'Noah', 'Luca', 'Emre', 'Yusuf', 'Diego', 'Sven', 'Omar', 'Rafael', 'Jonas'];
  const surnames = ['Silva', 'Kovač', 'Okafor', 'Lindberg', 'Ferreira', 'Haddad', 'Novak', 'Bianchi', 'Weber', 'Moreau', 'Tanaka', 'Osei'];
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const position = rng.pick(['GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LW', 'RW', 'ST']);
    const age = rng.int(16, 18);
    const rating = clamp(club.strength - 16 + rng.int(-4, 8) + academyLevel * 2, 48, 76);
    const potential = clamp(rating + rng.int(8, 22), rating + 5, 95);
    const id = `Y${save.season}${String(rng.int(100, 999))}`;
    const abilities = {} as NpcState['abilities'];
    for (const k of Object.keys(save.npc[Object.keys(save.npc)[0]].abilities)) {
      const base = k.startsWith('gk_') ? (position === 'GK' ? rating : 15) : position === 'GK' ? 35 : rating;
      abilities[k as keyof typeof abilities] = clamp(base + rng.int(-6, 6), 15, 90);
    }
    const npc: NpcState = {
      id, name: `${rng.pick(names)} ${rng.pick(surnames)}`, age, position, clubId: myClubId!, leagueId: club.leagueId,
      rating, potential, class: seed.classTiers.find((t) => rating >= t.minRating && rating <= t.maxRating)?.name ?? 'Rare Class',
      peakClass: seed.classTiers.find((t) => potential >= t.minRating && potential <= t.maxRating)?.name ?? 'Special Class',
      declineStartAge: 31, primeStartYear: save.season + 3, primeEndYear: save.season + 9, abilities,
      xp: 0, xpToNextLevel: 1000, availableAbilityPoints: 0, form: 6, morale: 80, seasonGoals: 0, seasonAssists: 0, careerGoals: 0, careerAssists: 0, seasonApps: 0,
      valueM: playerValueM(rating, age, potential), wageK: wageKFor(rating, age), growthModifier: 1.15, generated: true,
    };
    save.npc[id] = npc;
    out.push(`${npc.name} (${age}, ${position}, ${rating})`);
  }
  return out;
}

/** Build a fresh NPC for a custom club in career_club mode (generated squad). */
export function generateCustomClub(seed: SeedData, name: string, leagueId: string, rng: RNG): { clubId: string; squad: NpcState[] } {
  const clubId = `CUSTOM_${name.replace(/\s+/g, '_').toUpperCase()}`;
  const positions = ['GK', 'GK', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB', 'CDM', 'CDM', 'CM', 'CM', 'CAM', 'CAM', 'LW', 'RW', 'ST', 'ST', 'CF'];
  const squad: NpcState[] = positions.map((position, i) => {
    const age = rng.int(18, 31);
    const rating = clamp(66 + rng.int(-5, 6), 55, 78);
    const potential = clamp(rating + rng.int(2, 12), rating, 88);
    const abilities = {} as NpcState['abilities'];
    for (const k of Object.keys(seed.players[0].abilities)) {
      const base = k.startsWith('gk_') ? (position === 'GK' ? rating : 14) : position === 'GK' ? 38 : rating;
      abilities[k as keyof typeof abilities] = clamp(base + rng.int(-7, 7), 12, 92);
    }
    return {
      id: `${clubId}_${i}`, name: `Player ${String.fromCharCode(65 + (i % 26))}${i}`, age, position, clubId, leagueId, rating, potential,
      class: 'Special Class', peakClass: 'Rising Star Class', declineStartAge: 32, primeStartYear: 2005, primeEndYear: 2011, abilities,
      xp: 0, xpToNextLevel: 1000, availableAbilityPoints: 0, form: 6.5, morale: 75, seasonGoals: 0, seasonAssists: 0, careerGoals: 0, careerAssists: 0, seasonApps: 0,
      valueM: playerValueM(rating, age, potential), wageK: wageKFor(rating, age), growthModifier: 1, generated: true,
    };
  });
  return { clubId, squad };
}

/** Helper: European qualification preview for a club from the current table. */
export function euroPreview(table: LeagueTableRow[], leagueId: string, clubId: string): 'UCL' | 'UEL' | 'UECL' | null {
  const sorted = sortTable(table);
  const idx = sorted.findIndex((r) => r.clubId === clubId);
  if (idx < 0) return null;
  return euroSlotForPosition(leagueId, idx);
}

export { DOMESTIC_CUP, EURO_COMP_IDS };
