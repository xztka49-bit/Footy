/* ============================================================================
 * Matchday: simulate the managed club's fixture and every background fixture
 * on the same day, update tables, finances, player stats, media, interviews.
 * ========================================================================== */
import type { CompetitionState, Fixture, GameSave, LeagueTableRow, MatchResult, NpcState, SeedData, SocialPost } from './types';
import { RNG, clamp, round1, uid } from './util';
import { applyResultToTable, resultFor, simulateMatch, teamStrength } from './match';
import { FORMATIONS } from './constants';
import { roleAffinity } from './lineup';
import { matchTicketRevenueM, awayTicketShareM, recomputeWageBill, coachBonusMult, stadiumCapacityAt } from './economy';
import { addXp, calcOverall, classNameForRating, matchXpFor, npcSeasonGrowth, playerValueM } from './abilities';
import { leagueTeamsForSeason } from './calendar';
import { addNews, dailyHeadline, matchHeadline, pushSocial } from './media';

export interface MatchdayOutcome {
  results: MatchResult[];
  managed?: MatchResult;
  stopTriggers: GameSave['stopTriggers'];
  headlines: { title: string; body: string }[];
  playerInjured?: boolean;
}

/** Which competition is a fixture in (league id, domestic cup, or European). */
function isLeagueComp(compId: string, seed?: SeedData): boolean {
  if (seed) return seed.leagues.some((l) => l.id === compId);
  return ['PL', 'LL', 'SA', 'BL', 'L1'].includes(compId);
}

function compFor(save: GameSave, compId: string): CompetitionState | undefined {
  return save.competitions.find((c) => c.id === compId);
}

function clubStrengthOf(seed: SeedData, clubId: string): number {
  return seed.clubs.find((c) => c.id === clubId)?.strength ?? 70;
}

/** Are both clubs real clubs in the seed (TBD / cup minnows excluded)? */
function isRealClub(seed: SeedData, id: string): boolean {
  return seed.clubs.some((c) => c.id === id);
}

/** Readable name for clubs that are not in the seed: generated promoted sides (L1_P1) and cup minnows (cup_PL_3). */
export function syntheticName(seed: SeedData, id: string): string {
  const hit = seed.clubs.find((c) => c.id === id);
  if (hit) return hit.name;
  if (id === 'TBD') return 'TBD';
  const promo = /^([A-Z0-9]+)_P(\d+)$/.exec(id);
  if (promo) return `${seed.leagues.find((l) => l.id === promo[1])?.name ?? promo[1]} promoted #${promo[2]}`;
  if (id.startsWith('cup_')) return 'Lower-league side';
  return id;
}

export function simulateManagedMatch(save: GameSave, seed: SeedData, fixture: Fixture, rng: RNG): MatchResult {
  const myClubId = save.manager?.clubId ?? save.player?.clubId ?? '';
  const myClub = seed.clubs.find((c) => c.id === myClubId);
  const oppId = fixture.homeId === myClubId ? fixture.awayId : fixture.homeId;
  const oppClub = seed.clubs.find((c) => c.id === oppId);
  const formation = save.manager?.formation ?? '4-3-3';
  const slots = FORMATIONS[formation].slots;
  const lineup = (save.manager?.lineup ?? []).filter(Boolean);
  // Build available squad for the managed club: NPCs + career player
  const available: NpcState[] = [];
  for (const id of lineup) {
    if (id === 'CAREER' && save.player) {
      available.push(careerAsNpc(save.player));
    } else {
      const n = save.npc[id];
      if (n && n.clubId === myClubId && !n.injury) available.push(n);
    }
  }
  // Fill the 11 with best remaining available players if lineup incomplete
  if (available.length < 11) {
    const rest = Object.values(save.npc).filter((p) => p.clubId === myClubId && !p.injury && !available.some((a) => a.id === p.id)).sort((a, b) => b.rating - a.rating);
    for (const r of rest) { if (available.length >= 11) break; available.push(r); }
  }
  const oppPlayers = Object.values(save.npc).filter((p) => p.clubId === oppId && !p.injury);
  const baseStrength = teamStrength(myClubId, myClub?.strength ?? 70, save.npc, null, available.map((p) => p.id));
  // v5: hired head coach adds a team-strength bonus
  const coachMult = coachBonusMult(save.finance?.coachRating);
  const myStrength = coachMult === 1 ? baseStrength : { ...baseStrength, attack: baseStrength.attack * coachMult, midfield: baseStrength.midfield * coachMult, defense: baseStrength.defense * coachMult, overall: baseStrength.overall * coachMult };
  // if career player is in the XI include him in the strength calc
  const oppStrength = teamStrength(oppId, oppClub?.strength ?? 70, save.npc, null, oppPlayers.map((p) => p.id));
  const focusId = save.player && (lineup.includes('CAREER') || available.some((p) => p.id === 'CAREER')) ? 'CAREER' : undefined;
  const isHome = fixture.homeId === myClubId;
  const tactics = save.manager?.tactics ?? { mentality: 'Balanced', pressing: 'Medium', tempo: 'Normal' };
  const mentalMod = tactics.mentality === 'Attacking' ? 1.06 : tactics.mentality === 'Defensive' ? 0.95 : 1;
  const myRating = save.player ? calcOverall(save.player.abilities, save.player.profile.position) : 70;
  const academy = !!save.academy?.active;
  const myClass = save.player ? (save.player.class ?? classNameForRating(myRating)) : undefined;
  // academy fixtures are played by the youth side: weaker team, the career player is a prospect
  const youthStrength = academy ? { ...myStrength, attack: myStrength.attack * 0.9, midfield: myStrength.midfield * 0.9, defense: myStrength.defense * 0.9, gk: myStrength.gk * 0.9, overall: myStrength.overall * 0.9 } : myStrength;
  const oppName = oppClub?.name ?? syntheticName(seed, oppId);

  const ctx = {
    focusPlayerClass: myClass,
    focusPlayerYouth: academy,
    home: isHome ? { ...youthStrength, attack: youthStrength.attack * mentalMod } : oppStrength,
    away: isHome ? oppStrength : { ...youthStrength, attack: youthStrength.attack * mentalMod },
    homeAdvantage: 1.07,
    knockout: !isLeagueComp(fixture.competitionId, seed),
    focusClubId: myClubId,
    focusPlayerId: focusId,
    focusPlayerName: save.player?.profile.name,
    focusPlayerPosition: save.player?.profile.position,
    focusPlayerRating: myRating,
    homePlayers: isHome ? available : oppPlayers,
    awayPlayers: isHome ? oppPlayers : available,
    attendanceBase: isHome ? stadiumCapacityAt(myClub ?? { stadiumCapacity: 30000 } as any, save.finance?.stadiumLevel ?? 1) : (oppClub?.stadiumCapacity ?? 30000),
    neutral: fixture.competitionId === 'UEFA_SUPER_CUP' || (fixture.competitionId === 'UCL' && fixture.round >= 14),
    homeName: isHome ? (academy ? `${myClub?.name ?? 'Club'} U19` : (myClub?.name ?? 'Club')) : oppName,
    awayName: isHome ? oppName : (academy ? `${myClub?.name ?? 'Club'} U19` : (myClub?.name ?? 'Club')),
  };
  return simulateMatch(fixture, ctx as any, rng);
}

export function careerAsNpc(p: NonNullable<GameSave['player']>): NpcState {
  const ovr = calcOverall(p.abilities, p.profile.position);
  return {
    id: 'CAREER', name: p.profile.name, age: p.profile.age, position: p.profile.position, clubId: p.clubId, leagueId: p.leagueId,
    rating: ovr, potential: Math.min(99, ovr + 10), class: p.class ?? '', peakClass: p.class ?? '', declineStartAge: 32,
    primeStartYear: 2004, primeEndYear: 2012, abilities: p.abilities, xp: 0, xpToNextLevel: 1000, availableAbilityPoints: 0, form: p.form, morale: p.morale,
    seasonGoals: p.seasonGoals, seasonAssists: p.seasonAssists, careerGoals: p.careerGoals, careerAssists: p.careerAssists, seasonApps: p.seasonApps,
    valueM: p.valueM, wageK: p.contract?.wageK ?? 10, growthModifier: 1,
  };
}

function simulateBackgroundFixture(save: GameSave, seed: SeedData, fixture: Fixture, rng: RNG): MatchResult {
  const syntheticStrength = (id: string) => {
    // promoted filler clubs (L1_P1) are mid-table second-tier standard
    const m = /^([A-Z0-9]+)_P(\d+)$/.exec(id);
    if (m) return 66 - Number(m[2]) * 2;
    if (id.startsWith('cup_')) return 58;
    return 66;
  };
  const homeStrength = teamStrength(fixture.homeId, clubStrengthOf(seed, fixture.homeId) || syntheticStrength(fixture.homeId), save.npc, null);
  const awayStrength = teamStrength(fixture.awayId, clubStrengthOf(seed, fixture.awayId) || syntheticStrength(fixture.awayId), save.npc, null);
  const homePlayers = Object.values(save.npc).filter((p) => p.clubId === fixture.homeId);
  const awayPlayers = Object.values(save.npc).filter((p) => p.clubId === fixture.awayId);
  return simulateMatch(fixture, {
    home: homeStrength, away: awayStrength, homeAdvantage: 1.07, knockout: !isLeagueComp(fixture.competitionId, seed),
    homePlayers, awayPlayers, attendanceBase: (seed.clubs.find((c) => c.id === fixture.homeId)?.stadiumCapacity ?? 25000),
    neutral: fixture.competitionId === 'UEFA_SUPER_CUP' || (fixture.competitionId === 'UCL' && fixture.round >= 14),
    homeName: syntheticName(seed, fixture.homeId), awayName: syntheticName(seed, fixture.awayId),
  } as any, rng);
}

/** Credit goals/assists to NPC players from the event list. */
function creditNpcEvents(save: GameSave, result: MatchResult): void {
  for (const e of result.events) {
    if (!e.playerId) continue;
    const p = save.npc[e.playerId];
    if (!p) continue;
    if (e.type === 'goal' || e.type === 'penalty_goal') { p.seasonGoals++; p.careerGoals++; }
    if (e.type === 'assist') { p.seasonAssists++; p.careerAssists++; }
  }
  for (const id of [result.homeId, result.awayId]) {
    for (const p of Object.values(save.npc)) if (p.clubId === id) p.seasonApps++;
  }
}

/** Resolve knockout bracket placeholders for the next round of a cup/euro comp. */
function progressKnockout(save: GameSave, comp: CompetitionState, seed: SeedData, rng: RNG): MatchResult[] {
  const results: MatchResult[] = [];
  if (comp.type === 'league' || comp.stage === 'league_phase' || comp.stage === 'finished') return results;
  // find current knockout round fixtures (TBD pairings are filled when the previous round is complete)
  const byRound = new Map<number, Fixture[]>();
  for (const f of comp.fixtures) {
    if (f.round >= (comp.type === 'cup' ? 1 : 9)) { if (!byRound.has(f.round)) byRound.set(f.round, []); byRound.get(f.round)!.push(f); }
  }
  const rounds = [...byRound.keys()].sort((a, b) => a - b);
  for (const r of rounds) {
    const fxs = byRound.get(r)!;
    if (fxs.some((f) => !f.played)) break; // round not finished yet
    // fill next round from winners
    const winners = fxs.map((f) => {
      if (f.homePens !== undefined) return (f.homePens ?? 0) > (f.awayPens ?? 0) ? f.homeId : f.awayId;
      return (f.homeGoals ?? 0) > (f.awayGoals ?? 0) ? f.homeId : (f.awayGoals ?? 0) > (f.homeGoals ?? 0) ? f.awayId : f.homeId;
    });
    const nextRound = rounds[rounds.indexOf(r) + 1];
    if (nextRound === undefined) {
      if (winners.length === 1) { comp.winnerClubId = winners[0]; comp.stage = 'finished'; }
      continue;
    }
    const nextFxs = byRound.get(nextRound)!;
    for (let i = 0; i < nextFxs.length; i++) {
      const nf = nextFxs[i];
      if (nf.homeId === 'TBD') nf.homeId = winners[i * 2] ?? winners[0] ?? 'TBD';
      if (nf.awayId === 'TBD') nf.awayId = winners[i * 2 + 1] ?? winners[winners.length - 1] ?? 'TBD';
    }
  }
  return results;
}

/** After league phase fixtures finish, seed the knockout rounds with the top teams. */
function seedKnockoutFromTable(save: GameSave, comp: CompetitionState, rng: RNG): void {
  if (comp.stage !== 'league_phase' || !comp.table) return;
  const leaguePhaseFixtures = comp.fixtures.filter((f) => (comp.type === 'cup' ? f.round <= 2 : f.round <= 8));
  if (!leaguePhaseFixtures.every((f) => f.played)) return;
  const sorted = [...comp.table].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga));
  const koFixtures = comp.fixtures.filter((f) => f.homeId === 'TBD').sort((a, b) => a.round - b.round || a.day - b.day);
  // For UCL: top 8 bye to R16, 9-24 play a play-off round (round 9), then R16 (round 10). Simplify: round 9 = play-offs (16 teams 9-24), round 10 = R16 (8 top + 8 winners).
  const top8 = sorted.slice(0, 8).map((r) => r.clubId);
  const mid16 = sorted.slice(8, 24).map((r) => r.clubId);
  const round9 = koFixtures.filter((f) => f.round === 9);
  for (let i = 0; i < round9.length && i * 2 + 1 < mid16.length; i++) { round9[i].homeId = mid16[i * 2]; round9[i].awayId = mid16[i * 2 + 1]; }
  const round10 = koFixtures.filter((f) => f.round === 10);
  for (let i = 0; i < round10.length && i < top8.length; i++) { round10[i].homeId = top8[i]; }
  comp.stage = 'round_of_16';
}

export function simulateMatchday(save: GameSave, seed: SeedData, rng: RNG): MatchdayOutcome {
  const myClubId = save.manager?.clubId ?? save.player?.clubId ?? '';
  const day = save.dayIndex;
  const todays = save.fixtures.filter((f) => f.day === day && !f.played);
  const results: MatchResult[] = [];
  const headlines: { title: string; body: string }[] = [];
  const stopTriggers: GameSave['stopTriggers'] = [];
  let managed: MatchResult | undefined;
  const myClub = seed.clubs.find((c) => c.id === myClubId);

  // managed fixture first (so the focus stats are set before table updates)
  const managedFixture = todays.find((f) => f.homeId === myClubId || f.awayId === myClubId);
  if (managedFixture) {
    managed = simulateManagedMatch(save, seed, managedFixture, rng);
    results.push(managed);
  }
  for (const f of todays) {
    if (managedFixture && f.id === managedFixture.id) continue;
    // skip fixtures with TBD / cup minnows not in the seed: resolve them with a quick synthetic result
    if (!isRealClub(seed, f.homeId) || !isRealClub(seed, f.awayId)) {
      const hg = rng.int(0, 3); const ag = rng.int(0, 3);
      const isLeagueComp = seed.leagues.some((l) => l.id === f.competitionId);
      const res: MatchResult = { fixtureId: f.id, competitionId: f.competitionId, homeId: f.homeId, awayId: f.awayId, homeGoals: hg, awayGoals: ag, events: [], attendance: 8000, narrative: `${syntheticName(seed, f.homeId)} ${hg}-${ag} ${syntheticName(seed, f.awayId)}` };
      // knockout ties must produce a winner on penalties
      if (!isLeagueComp && hg === ag) {
        res.homePens = rng.int(3, 5); res.awayPens = res.homePens === 5 ? 4 : res.homePens + 1;
      }
      results.push(res);
      continue;
    }
    results.push(simulateBackgroundFixture(save, seed, f, rng));
  }

  for (const r of results) {
    const fx = save.fixtures.find((f) => f.id === r.fixtureId)!;
    fx.played = true; fx.homeGoals = r.homeGoals; fx.awayGoals = r.awayGoals; fx.homePens = r.homePens; fx.awayPens = r.awayPens; fx.attendance = r.attendance;
    const comp = compFor(save, r.competitionId);
    if (comp && comp.type === 'league' && comp.table) comp.table = applyResultToTable(comp.table, r);
    if (comp && (comp.type === 'european' || comp.type === 'cup') && comp.table && r.competitionId !== 'UEFA_SUPER_CUP') {
      // league phase table for european comps; cup early rounds don't update a table
      if (comp.type === 'european') comp.table = applyResultToTable(comp.table, r);
    }
    creditNpcEvents(save, r);
  }

  // finish: apply knockout progression + seeding for all comps touched today
  const compsToday = new Set(results.map((r) => r.competitionId));
  for (const cid of compsToday) {
    const comp = compFor(save, cid);
    if (!comp) continue;
    if (comp.type === 'european' && comp.id !== 'UEFA_SUPER_CUP') {
      seedKnockoutFromTable(save, comp, rng);
      progressKnockout(save, comp, seed, rng);
    } else if (comp.type === 'cup') {
      progressKnockout(save, comp, seed, rng);
    } else if (comp.type === 'european' && comp.id === 'UEFA_SUPER_CUP') {
      const f = comp.fixtures[0];
      if (f.played) { comp.winnerClubId = (f.homePens ?? 0) > (f.awayPens ?? 0) ? f.homeId : (f.homeGoals ?? 0) > (f.awayGoals ?? 0) ? f.homeId : f.awayId; comp.stage = 'finished'; }
    }
  }

  if (!managed || !managedFixture) {
    // still persist table progression from background sims
    return { results, stopTriggers, headlines };
  }
  save.lastMatch = managed;

  // ---- managed club post-match processing ----
  const oppId = managedFixture.homeId === myClubId ? managedFixture.awayId : managedFixture.homeId;
  const oppClub = seed.clubs.find((c) => c.id === oppId);
  const isHome = managedFixture.homeId === myClubId;
  const gf = isHome ? managed.homeGoals : managed.awayGoals;
  const ga = isHome ? managed.awayGoals : managed.homeGoals;
  const outcome = resultFor(managed, myClubId);
  const comp = compFor(save, managedFixture.competitionId);
  const isLeague = comp?.type === 'league';
  const cleanSheet = ga === 0;

  // finance: ticket revenue
  if (save.finance && myClub) {
    if (isHome) {
      const rev = matchTicketRevenueM(myClub, save.finance, managed.attendance);
      save.finance.ticketRevenueM = round1(save.finance.ticketRevenueM + rev);
      save.finance.balanceM = round1(save.finance.balanceM + rev);
      save.finance.fanBaseM = round1(save.finance.fanBaseM + (outcome === 'W' ? 0.03 : outcome === 'D' ? 0.01 : -0.01));
    } else {
      const rev = awayTicketShareM(oppClub ?? myClub, save.finance, managed.attendance);
      save.finance.ticketRevenueM = round1(save.finance.ticketRevenueM + rev);
      save.finance.balanceM = round1(save.finance.balanceM + rev);
    }
    if (outcome === 'W') save.finance.balanceM = round1(save.finance.balanceM + 0.085);
    else if (outcome === 'D') save.finance.balanceM = round1(save.finance.balanceM + 0.03);
  }

  // news + social
  const headline = matchHeadline(save, myClub?.name ?? 'Club', oppClub?.name ?? 'Opponent', gf, ga, save.player?.profile.name, managed.playerGoals ?? 0);
  headlines.push(headline);
  addNews(save, { category: 'match', title: headline.title, body: `${managed.narrative} ${isLeague ? '' : `(${comp?.name ?? 'Cup'})`}` });
  pushSocial(save, { kind: outcome === 'W' ? 'fan' : outcome === 'L' ? 'pundit' : 'fan', author: outcome === 'W' ? '@matchday_vibes' : outcome === 'L' ? '@thefootballdaily' : '@footyfan_92', text: outcome === 'W' ? `${myClub?.name} win ${gf}-${ga}! Scenes at the stadium 🎉` : outcome === 'L' ? `Tough one for ${myClub?.name}, ${gf}-${ga}. Back to the drawing board.` : `${myClub?.name} ${gf}-${ga} ${oppClub?.name} — a point apiece.`, tone: outcome === 'W' ? 'positive' : outcome === 'L' ? 'negative' : 'neutral', likes: rng.int(50, 600) });
  const extra = dailyHeadline(save, rng);
  if (extra) save.news.unshift(extra);

  // NPC season stats already credited; career player:
  const p = save.player;
  let playerInjured = false;
  if (p) {
    const academy = !!save.academy?.active;
    const minutes = managed.playerMinutes ?? 90;
    // academy fixtures: youth-level stats only (no first-team apps)
    if (academy) {
      save.academy!.apps += 1;
      save.academy!.goals += managed.playerGoals ?? 0;
      save.academy!.assists += managed.playerAssists ?? 0;
      p.fitness = clamp(p.fitness - 6 + rng.int(0, 3), 30, 100);
      p.morale = clamp(p.morale + (outcome === 'W' ? 3 : outcome === 'D' ? 1 : -1) + ((managed.playerGoals ?? 0) > 0 ? 2 : 0), 0, 100);
      p.form = round1(clamp((p.form * 3 + (managed.playerRating ?? 6.5)) / 4, 4, 10));
      // reduced XP: youth football is a development stage
      const xp = Math.round(matchXpFor(outcome, managed.playerGoals ?? 0, managed.playerAssists ?? 0, false, seed.progression) * 0.6);
      addXp(p.abilityState, xp, seed.progression);
      p.trustManager = clamp(p.trustManager + ((managed.playerRating ?? 6) >= 7.5 ? 2 : 0), 0, 100);
    } else {
    p.apps++; p.seasonApps++; p.careerApps++;
    p.seasonGoals += managed.playerGoals ?? 0; p.careerGoals += managed.playerGoals ?? 0;
    p.seasonAssists += managed.playerAssists ?? 0; p.careerAssists += managed.playerAssists ?? 0;
    if (p.profile.position === 'GK' && cleanSheet) p.cleanSheets++;
    p.ratingSum += managed.playerRating ?? 6.5;
    p.form = round1(clamp((p.form * 3 + (managed.playerRating ?? 6.5)) / 4, 4, 10));
    p.morale = clamp(p.morale + (outcome === 'W' ? 4 : outcome === 'D' ? 1 : -3) + ((managed.playerGoals ?? 0) > 0 ? 3 : 0), 0, 100);
    p.trustManager = clamp(p.trustManager + (outcome === 'W' ? 3 : outcome === 'L' ? -2 : 0) + ((managed.playerRating ?? 6) >= 7.5 ? 2 : 0), 0, 100);
    // XP
    const xp = matchXpFor(outcome, managed.playerGoals ?? 0, managed.playerAssists ?? 0, cleanSheet && p.profile.position === 'GK', seed.progression);
    addXp(p.abilityState, xp, seed.progression);
    // fame / fans
    const fameGain = (managed.playerGoals ?? 0) * 2 + (managed.playerAssists ?? 0) * 1 + (outcome === 'W' ? 1 : 0) + ((managed.playerRating ?? 6) >= 8 ? 2 : 0);
    p.fame = clamp(p.fame + fameGain, 0, 100);
    p.followers += fameGain * 400 + rng.int(50, 250);
    p.fans += fameGain * 150;
    p.reputation = clamp(p.reputation + (outcome === 'W' ? 0.6 : -0.2), 0, 100);
    // value follows the rating (re-valued after every match, not only on goals)
    const ovrNow = calcOverall(p.abilities, p.profile.position);
    p.valueM = playerValueM(ovrNow, p.profile.age, Math.min(99, ovrNow + 10));
    // performance-based value drift: a strong display raises it further
    if ((managed.playerRating ?? 6) >= 7.8) p.valueM = Math.round((p.valueM * 1.03 + (managed.playerGoals ?? 0) * 0.3) * 10) / 10;
    }
    // injury chance: 6% per match, higher with low fitness
    if (!p.injury && rng.chance(0.05 + (p.fitness < 70 ? 0.05 : 0))) {
      const major = rng.chance(0.18);
      const days = major ? rng.int(42, 120) : rng.int(5, 24);
      p.injury = { id: uid('INJ'), playerId: 'CAREER', type: major ? ['Hamstring tear', 'ACL sprain', 'Metatarsal fracture'][rng.int(0, 2)] : ['Knock', 'Ankle sprain', 'Groin strain', 'Calf tightness'][rng.int(0, 3)], daysOut: days, daysRemaining: days, severity: major ? 'major' : days > 14 ? 'moderate' : 'minor', day };
      save.injuries.push(p.injury);
      playerInjured = true;
      addNews(save, { category: 'injury', title: `${p.profile.name} injured: ${p.injury.type}`, body: `Expected out for ${days} days.` });
      if (major) stopTriggers.push({ id: uid('ST'), day, kind: 'major_injury', title: `Major injury: ${p.injury.type}`, body: `${p.profile.name} faces ${days} days on the sidelines.` });
    }
    // post-match interview chance
    if (rng.chance(0.3) || (managed.playerRating ?? 6) >= 8.5) {
      stopTriggers.push({ id: uid('ST'), day, kind: 'interview', title: 'Post-match media interview', body: `${save.player?.profile.name} is requested by the media.` });
    }
    // player of the match bonus
    if (managed.playerOfMatch) p.fame = clamp(p.fame + 1, 0, 100);
  }
  return { results, managed, stopTriggers, headlines, playerInjured };
}

/** Called when the season's league fixtures are all complete: final standings, promotion/relegation, prizes. */
export function isLeagueComplete(save: GameSave, compId: string): boolean {
  const comp = save.competitions.find((c) => c.id === compId);
  if (!comp || comp.type !== 'league') return false;
  return comp.fixtures.length > 0 && comp.fixtures.every((f) => f.played);
}

/** Recompute wage bill for the managed club after transfers. */
export function refreshFinance(save: GameSave): void {
  if (save.finance && save.manager) recomputeWageBill(save.finance, save.manager.clubId, save.npc);
}

/** Assign player rating helper for the UI. */
export function careerOverall(save: GameSave): number {
  return save.player ? calcOverall(save.player.abilities, save.player.profile.position) : 0;
}
