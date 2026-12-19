/* ============================================================================
 * Calendar & fixture generation for the 2002-2026 European season.
 *   - 10 leagues in two tiers (Big Five 20/20/20/18/18 + Eredivisie 18, Primeira 18,
 *     EFL Championship 24, Belgian Pro League 16, Süper Lig 18; historical sizes honoured)
 *   - Domestic cups (tier 1 only): FA Cup, Copa del Rey, Coppa Italia, DFB-Pokal, Coupe de France
 *   - UEFA: UCL (36-team Swiss league phase from 2024-25, group stage before),
 *           UEL, UECL (from 2021-22), UEFA Super Cup
 * Season runs Jul 1 -> Jun 30; dayIndex 0 = Jul 1.
 * ========================================================================== */
import type { ClubDef, CompetitionState, Fixture, LeagueTableRow, SeedData } from './types';
import { ECONOMY, LEAGUE_DEFS, leagueTeamCountFor } from './constants';
import { RNG, SEASON_DAYS } from './util';

export const DOMESTIC_CUP: Record<string, { id: string; name: string }> = {
  PL: { id: 'FA_CUP', name: 'FA Cup' },
  LL: { id: 'COPA_DEL_REY', name: 'Copa del Rey' },
  SA: { id: 'COPPA_ITALIA', name: 'Coppa Italia' },
  BL: { id: 'DFB_POKAL', name: 'DFB-Pokal' },
  L1: { id: 'COUPE_DE_FRANCE', name: 'Coupe de France' },
};

export const EURO_COMP_IDS = { ucl: 'UCL', uel: 'UEL', uecl: 'UECL', superCup: 'UEFA_SUPER_CUP' } as const;

/** Match days (dayIndex from Jul 1) for league rounds. 38 rounds for 20-team leagues, 34 for 18-team. */
function leagueRoundDays(teams: number, rng: RNG): number[] {
  const rounds = (teams - 1) * 2;
  const days: number[] = [];
  // Rounds 1..R spread from mid-Aug (day 44) to mid-May (day 312) with a winter break (rounds around day 165-180 skipped to Jan)
  const start = 44 + rng.int(0, 3);
  const winterBreakStart = 160; // mid-December
  const winterBreakEnd = 190; // mid-January
  const totalSpan = 268;
  for (let r = 0; r < rounds; r++) {
    // compressed before and after winter break
    const beforeCount = Math.round(rounds * 0.45);
    let d: number;
    if (r < beforeCount) d = start + Math.round((r * (winterBreakStart - start - 8)) / Math.max(1, beforeCount - 1));
    else d = winterBreakEnd + Math.round(((r - beforeCount) * (totalSpan - (winterBreakEnd - start))) / Math.max(1, rounds - beforeCount - 1));
    days.push(d);
  }
  return days;
}

/** Circle method round-robin: returns rounds of pairings for even n teams. */
export function roundRobin(teamIds: string[]): [string, string][][] {
  const teams = [...teamIds];
  if (teams.length % 2 === 1) teams.push('__BYE__');
  const n = teams.length;
  const rounds: [string, string][][] = [];
  const arr = [...teams];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a === '__BYE__' || b === '__BYE__') continue;
      // alternate home/away by round parity
      pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    // rotate all but first
    arr.splice(1, 0, arr.pop() as string);
  }
  // second half with reversed home/away
  const second = rounds.map((rd) => rd.map(([a, b]) => [b, a] as [string, string]));
  return [...rounds, ...second];
}

export function clubsInLeague(seed: SeedData, leagueId: string): ClubDef[] {
  return seed.clubs.filter((c) => c.leagueId === leagueId).sort((a, b) => b.strength - a.strength);
}

/** Pick the league's team list for a season, applying historical format (18/20 teams).
 *  - If the seed has more clubs than the season's format, the strongest `teams` clubs play in
 *    the top flight (e.g. Serie A 2002 with 18 teams, Ligue 1 2002 with 20 teams).
 *  - If the seed has fewer clubs than the season's format (e.g. Ligue 1 had 20 clubs until
 *    2022-23 but the 2026 seed only holds 18), the remaining places are filled with
 *    promoted lower-division clubs (`L1_P1`, `L1_P2`, ...) that exist only in that season's
 *    fixtures/table. Their matches resolve as generated minnows in the match engine. */
export function leagueTeamsForSeason(seed: SeedData, leagueId: string, season: number, rng: RNG): string[] {
  const league = seed.leagues.find((l) => l.id === leagueId)!;
  const teams = leagueTeamCountFor(league, season);
  const clubs = clubsInLeague(seed, leagueId);
  const out = clubs.slice(0, Math.min(teams, clubs.length)).map((c) => c.id);
  for (let i = clubs.length; i < teams; i++) out.push(`${leagueId}_P${i - clubs.length + 1}`);
  return out;
}

/** Swiss / league-phase fixture generator: every team plays `matchdays` games against
 *  distinct opponents. The circle method is run over the team list directly (an even team
 *  count is required, e.g. 36 teams for the 2024-25 UCL league phase); the first
 *  `matchdays` rounds of the double round-robin already give unique pairings, so the
 *  rounds are simply returned in shuffled order with random home/away. */
export function swissLeaguePhase(teamIds: string[], rng: RNG, matchdays = 8): [string, string][][] {
  const real = rng.shuffle([...teamIds]);
  const pool = [...real];
  if (pool.length % 2 === 1) pool.push('__BYE');
  const all = roundRobin(pool);
  const rounds: [string, string][][] = [];
  for (const rd of all) {
    const pairs = rd.filter(([h, a]) => h !== '__BYE' && a !== '__BYE') as [string, string][];
    if (pairs.length) rounds.push(rng.shuffle(pairs));
    if (rounds.length >= matchdays) break;
  }
  return rounds;
}

export function emptyTable(clubIds: string[]): LeagueTableRow[] {
  return clubIds.map((clubId) => ({ clubId, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0, form: [] }));
}

export function sortTable(table: LeagueTableRow[]): LeagueTableRow[] {
  return [...table].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.clubId.localeCompare(b.clubId));
}

/** Build all fixtures + competition skeletons for a new season. */
export function generateSeason(seed: SeedData, season: number, rng: RNG): { fixtures: Fixture[]; competitions: CompetitionState[] } {
  const fixtures: Fixture[] = [];
  const competitions: CompetitionState[] = [];
  let fxCounter = 0;
  const addFixture = (competitionId: string, round: number, day: number, homeId: string, awayId: string) => {
    fixtures.push({ id: `F${season}_${String(++fxCounter).padStart(4, '0')}`, competitionId, round, day, homeId, awayId, played: false });
  };

  // ---- League competitions (all 10 divisions across two tiers) ----
  const leagueTeams: Record<string, string[]> = {};
  for (const league of seed.leagues) {
    const teams = leagueTeamsForSeason(seed, league.id, season, rng);
    leagueTeams[league.id] = teams;
    const rounds = roundRobin(teams);
    const days = leagueRoundDays(teams.length, rng);
    rounds.forEach((pairs, ri) => pairs.forEach(([h, a]) => addFixture(league.id, ri + 1, days[ri] ?? 44 + ri * 7, h, a)));
    competitions.push({ id: league.id, name: league.name, type: 'league', leagueId: league.id, table: emptyTable(teams), stage: 'league', fixtures: fixtures.filter((f) => f.competitionId === league.id) });
  }

  // ---- Domestic cups (single-elimination; tier-1 leagues only) ----
  for (const league of seed.leagues) {
    if (league.tier !== 1) continue;
    const cup = DOMESTIC_CUP[league.id];
    if (!cup) continue;
    const topClubs = leagueTeams[league.id];
    const lower: string[] = [];
    for (let i = 0; i < 32; i++) lower.push(`cup_${league.id}_${i}`);
    // 64-team knockout: 32 top-flight clubs + 32 lower-league sides -> 6 rounds to the final
    const field = [...topClubs.slice(0, 32), ...lower.slice(0, Math.max(0, 64 - topClubs.length))];
    // Round 1 (day ~70), Round 2 (~100), QF (~150), SF (~235), Final (~300)
    const roundDays = [60, 95, 130, 200, 250, 320];
    let entrants = rng.shuffle(field);
    let round = 1;
    let dayIdx = 0;
    while (entrants.length > 2 && round <= 6) {
      const next: string[] = [];
      const byes = entrants.length % 2 === 1 ? [entrants.pop() as string] : [];
      for (let i = 0; i < entrants.length; i += 2) {
        addFixture(cup.id, round, roundDays[Math.min(dayIdx, roundDays.length - 1)], entrants[i], entrants[i + 1]);
        next.push(entrants[i]);
      }
      entrants = [...next, ...byes];
      round++;
      dayIdx++;
    }
    competitions.push({ id: cup.id, name: cup.name, type: 'cup', leagueId: league.id, stage: 'round_of_16', fixtures: fixtures.filter((f) => f.competitionId === cup.id) });
  }

  // ---- European competitions ----
  // Strength-ranked clubs: top 4 from each league for UCL, next 2-3 for UEL, next for UECL
  // Each league's clubs ranked by strength; the top 4 of every league go to the UCL (4*5 = 20) plus the next 16 best
  // to reach the 36-team league phase; the UEL takes the next 32 ranked clubs and the UECL the following 32.
  const ranked = [...seed.leagues].filter((l) => l.tier === 1).flatMap((l) => [...leagueTeams[l.id]].sort((a, b) => (seed.clubs.find((c) => c.id === b)?.strength ?? 0) - (seed.clubs.find((c) => c.id === a)?.strength ?? 0)).map((id, i) => ({ id, leagueId: l.id, rank: i })));
  const byRank = (maxRank: number) => ranked.filter((r) => r.rank < maxRank).map((r) => r.id);
  const strengthOf = (id: string) => seed.clubs.find((c) => c.id === id)?.strength ?? 0;
  const top4 = byRank(4);
  const rest = byRank(20).filter((id) => !top4.includes(id)).sort((a, b) => strengthOf(b) - strengthOf(a));
  const uclTeams = [...top4, ...rest].slice(0, 36);
  const used = new Set(uclTeams);
  const uelPool = [...byRank(8), ...byRank(20)].filter((id, i, arr) => arr.indexOf(id) === i && !used.has(id)).sort((a, b) => strengthOf(b) - strengthOf(a));
  const uelTeams = uelPool.slice(0, 32);
  uelTeams.forEach((id) => used.add(id));
  const ueclPool = [...byRank(20)].filter((id) => !used.has(id)).sort((a, b) => strengthOf(b) - strengthOf(a));
  const ueclTeams = ueclPool.slice(0, 32);
  ueclTeams.forEach((id) => used.add(id));

  const euroDays = (n: number, start: number, end: number) => Array.from({ length: n }, (_, i) => Math.round(start + (i * (end - start)) / Math.max(1, n - 1)));

  // UCL: 36-team Swiss league phase from 2024-25; before that 32-team groups (8 groups of 4) represented as league phase with 6 matchdays.
  const uclSwiss = season >= 2024;
  const uclMatchdays = uclSwiss ? 8 : 6;
  const uclRounds = swissLeaguePhase(uclTeams, rng, uclMatchdays);
  const uclDays = euroDays(uclMatchdays, 60, 175);
  uclRounds.forEach((pairs, i) => pairs.forEach(([h, a]) => addFixture(EURO_COMP_IDS.ucl, i + 1, uclDays[i], h, a)));
  // knockout: R16 (Feb), QF (Mar-Apr), SF (Apr-May), Final (May 30 = day 333)
  const koRounds: { round: number; day: number }[] = [
    { round: 9, day: 228 }, { round: 10, day: 243 }, { round: 11, day: 262 }, { round: 12, day: 276 }, { round: 13, day: 292 }, { round: 14, day: 333 },
  ];
  koRounds.forEach((k) => addFixture(EURO_COMP_IDS.ucl, k.round, k.day, 'TBD', 'TBD'));
  competitions.push({ id: EURO_COMP_IDS.ucl, name: season >= 2024 ? 'UEFA Champions League (Swiss)' : 'UEFA Champions League', type: 'european', stage: 'league_phase', table: emptyTable(uclTeams), fixtures: fixtures.filter((f) => f.competitionId === EURO_COMP_IDS.ucl) });

  const uelRounds = swissLeaguePhase(uelTeams, rng, 6);
  const uelDays = euroDays(6, 70, 170);
  uelRounds.forEach((pairs, i) => pairs.forEach(([h, a]) => addFixture(EURO_COMP_IDS.uel, i + 1, uelDays[i], h, a)));
  [{ round: 7, day: 236 }, { round: 8, day: 262 }, { round: 9, day: 280 }, { round: 10, day: 296 }, { round: 11, day: 336 }].forEach((k) => addFixture(EURO_COMP_IDS.uel, k.round, k.day, 'TBD', 'TBD'));
  competitions.push({ id: EURO_COMP_IDS.uel, name: 'UEFA Europa League', type: 'european', stage: 'league_phase', table: emptyTable(uelTeams), fixtures: fixtures.filter((f) => f.competitionId === EURO_COMP_IDS.uel) });

  if (season >= 2021) {
    const ueclRounds = swissLeaguePhase(ueclTeams, rng, 6);
    const ueclDays = euroDays(6, 75, 172);
    ueclRounds.forEach((pairs, i) => pairs.forEach(([h, a]) => addFixture(EURO_COMP_IDS.uecl, i + 1, ueclDays[i], h, a)));
    [{ round: 7, day: 240 }, { round: 8, day: 266 }, { round: 9, day: 284 }, { round: 10, day: 300 }, { round: 11, day: 338 }].forEach((k) => addFixture(EURO_COMP_IDS.uecl, k.round, k.day, 'TBD', 'TBD'));
    competitions.push({ id: EURO_COMP_IDS.uecl, name: 'UEFA Europa Conference League', type: 'european', stage: 'league_phase', table: emptyTable(ueclTeams), fixtures: fixtures.filter((f) => f.competitionId === EURO_COMP_IDS.uecl) });
  }

  // UEFA Super Cup: UCL winner vs UEL winner - placed mid-August of next season (day ~50)
  addFixture(EURO_COMP_IDS.superCup, 1, 52, 'TBD', 'TBD');
  competitions.push({ id: EURO_COMP_IDS.superCup, name: 'UEFA Super Cup', type: 'european', stage: 'final', fixtures: fixtures.filter((f) => f.competitionId === EURO_COMP_IDS.superCup) });

  // sort fixtures by day
  fixtures.sort((a, b) => a.day - b.day);
  return { fixtures, competitions };
}

/** Days in a season (365). */
export const DAYS_PER_SEASON = SEASON_DAYS;

/** Return fixtures on a given day (optionally for a club). */
export function fixturesOnDay(fixtures: Fixture[], day: number, clubId?: string): Fixture[] {
  return fixtures.filter((f) => f.day === day && f.homeId !== 'TBD' && f.awayId !== 'TBD' && (!clubId || f.homeId === clubId || f.awayId === clubId));
}

/** Next fixture day for a club at or after `day`. */
export function nextFixtureDay(fixtures: Fixture[], day: number, clubId: string): number | null {
  const upcoming = fixtures.filter((f) => !f.played && f.day >= day && f.homeId !== 'TBD' && f.awayId !== 'TBD' && (f.homeId === clubId || f.awayId === clubId)).sort((a, b) => a.day - b.day);
  return upcoming.length ? upcoming[0].day : null;
}

/** Is day inside a transfer window? Summer: Jul 1 - Aug 31 (days 0..61); Winter: Jan 1 - Jan 31 (days 184..214). */
export function isTransferWindow(dayIndex: number): { open: boolean; label: string } {
  const d = new Date(Date.UTC(2002, 6, 1)); d.setUTCDate(d.getUTCDate() + dayIndex);
  const m = d.getUTCMonth(); const day = d.getUTCDate();
  if (m === 6 || (m === 7 && day <= 31)) return { open: true, label: 'Summer window' };
  if (m === 0 && day <= 31) return { open: true, label: 'Winter window' };
  return { open: false, label: 'Closed' };
}

/** Is day the final day of a window? */
export function isWindowDeadline(dayIndex: number): boolean {
  const d = new Date(Date.UTC(2002, 6, 1)); d.setUTCDate(d.getUTCDate() + dayIndex);
  const m = d.getUTCMonth(); const day = d.getUTCDate();
  return (m === 7 && day === 31) || (m === 0 && day === 31);
}

/** European qualification slots per league by final league position (0-based index).
 *  Tier-2 divisions do not qualify directly for Europe (v5). */
export function euroSlotForPosition(leagueId: string, pos: number): 'UCL' | 'UEL' | 'UECL' | null {
  const league = LEAGUE_DEFS.find((l) => l.id === leagueId);
  if (league && league.tier === 2) return null;
  const uclSlots = leagueId === 'PL' || leagueId === 'LL' || leagueId === 'SA' ? 4 : 3;
  const uelSlots = 2;
  const ueclSlots = 1;
  if (pos < uclSlots) return 'UCL';
  if (pos < uclSlots + uelSlots) return 'UEL';
  if (pos < uclSlots + uelSlots + ueclSlots) return 'UECL';
  return null;
}

/** League revenue model (spec §6, GBP). */
export function leagueTvRevenueM(leagueId: string, position: number): number {
  const league = seedLeagueTv(leagueId);
  const [min, max] = ECONOMY.tvLiveRangeM;
  const share = Math.max(0, 1 - (position - 1) / 20);
  return Math.round((min + (max - min) * Math.pow(share, 1.35)) * (league / 175) * 10) / 10;
}

function seedLeagueTv(leagueId: string): number {
  return LEAGUE_DEFS.find((l) => l.id === leagueId)?.tvPoolM ?? 100;
}
