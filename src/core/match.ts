/* ============================================================================
 * Match simulation engine: deterministic per fixture, weighted by club
 * strength + tactics + form, with penalty shootouts, player performance and
 * narrative events. Used for both the managed club and background leagues.
 * ========================================================================== */
import type { Fixture, LeagueTableRow, MatchEvent, MatchResult, NpcState, Position } from './types';
import { RNG, clamp } from './util';
import { goalInvolvementChance } from './abilities';

export interface TeamStrength {
  attack: number;
  midfield: number;
  defense: number;
  gk: number;
  overall: number;
}

const ATTACK_POS: Position[] = ['ST', 'CF', 'LW', 'RW', 'SS'];
const MID_POS: Position[] = ['CAM', 'CM', 'CDM', 'LM', 'RM'];
const DEF_POS: Position[] = ['CB', 'LB', 'RB'];

/** Compute team strength from the available (non-injured) squad, picking the best XI for a formation. */
export function teamStrength(clubId: string, clubStrength: number, npcs: Record<string, NpcState>, formationSlots: Position[] | null, availableIds?: string[]): TeamStrength {
  const squad = Object.values(npcs).filter((p) => p.clubId === clubId && (!availableIds || availableIds.includes(p.id)));
  if (!squad.length) {
    return { attack: clubStrength, midfield: clubStrength, defense: clubStrength, gk: clubStrength, overall: clubStrength };
  }
  const fit = (p: NpcState) => p.rating * (p.injury ? 0.55 : 1) * (0.92 + clamp((p.form - 5) / 10, 0, 0.16));
  const byPos = (positions: Position[]) => squad.filter((p) => positions.includes(p.position as Position)).sort((a, b) => fit(b) - fit(a));
  const gkList = byPos(['GK']);
  const defList = byPos(DEF_POS);
  const midList = byPos(MID_POS);
  const attList = byPos(ATTACK_POS);
  const avg = (arr: NpcState[], n: number, fallback: number) => {
    const picked = arr.slice(0, n);
    if (!picked.length) return fallback;
    return picked.reduce((s, p) => s + fit(p), 0) / picked.length;
  };
  // Fill missing lines from the best remaining outfielders
  const used = new Set<string>();
  const take = (list: NpcState[], n: number, fb: number) => {
    const picked = list.filter((p) => !used.has(p.id)).slice(0, n);
    picked.forEach((p) => used.add(p.id));
    return picked.length ? picked.reduce((s, p) => s + fit(p), 0) / picked.length : fb;
  };
  const gk = avg(gkList, 1, clubStrength * 0.9);
  gkList.slice(0, 1).forEach((p) => used.add(p.id));
  const defense = take(defList, 4, clubStrength * 0.95);
  const midfield = take(midList, 4, clubStrength * 0.95);
  const attack = take(attList, 3, clubStrength * 0.95);
  const overall = (attack * 0.33 + midfield * 0.34 + defense * 0.23 + gk * 0.1);
  return { attack, midfield, defense, gk, overall };
}

export interface SimContext {
  home: TeamStrength;
  away: TeamStrength;
  homeAdvantage?: number;
  knockout?: boolean;
  /** Managed club id whose player performance should be tracked */
  focusClubId?: string;
  /** Player ids on focus club that should get goal/assist credit (e.g. career player) */
  focusPlayerId?: string;
  focusPlayerName?: string;
  focusPlayerPosition?: Position;
  focusPlayerRating?: number;
  /** Neutral venue (final) */
  neutral?: boolean;
  /** Players of both squads, for goal/assist attribution */
  homePlayers?: NpcState[];
  awayPlayers?: NpcState[];
  attendanceBase?: number;
  /** Readable club names for the narrative (defaults to the club ids). */
  homeName?: string;
  awayName?: string;
  /** Class tier of the focus player: drives the chance to score / assist. */
  focusPlayerClass?: string;
  /** Youth / academy match: the focus player plays with reduced influence. */
  focusPlayerYouth?: boolean;
}

/** Poisson sample via Knuth. */
function poisson(lambda: number, rng: RNG): number {
  const L = Math.exp(-lambda);
  let k = 0; let p = 1;
  do { k++; p *= rng.next(); } while (p > L && k < 12);
  return k - 1;
}

function xgFor(att: TeamStrength, def: TeamStrength, advantage: number): number {
  const ratio = (att.attack * 0.6 + att.midfield * 0.4) / Math.max(1, def.defense * 0.62 + def.gk * 0.38);
  return clamp(1.32 * Math.pow(ratio, 3.1) * advantage, 0.15, 5.2);
}

function pickScorer(attack: TeamStrength, players: NpcState[], rng: RNG): NpcState | null {
  if (!players.length) return null;
  const weights = players.map((p) => {
    const posW = ATTACK_POS.includes(p.position as Position) ? 1 : MID_POS.includes(p.position as Position) ? 0.42 : DEF_POS.includes(p.position as Position) ? 0.12 : 0.01;
    return Math.pow(Math.max(1, p.rating - 40), 1.6) * posW;
  });
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rng.next() * total;
  for (let i = 0; i < players.length; i++) { r -= weights[i]; if (r <= 0) return players[i]; }
  return players[0];
}

function pickAssister(players: NpcState[], scorerId: string | undefined, rng: RNG): NpcState | null {
  const pool = players.filter((p) => p.id !== scorerId && p.position !== 'GK');
  if (!pool.length) return null;
  const weights = pool.map((p) => (MID_POS.includes(p.position as Position) ? 1.5 : ATTACK_POS.includes(p.position as Position) ? 1.0 : 0.35) * (p.rating - 40));
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rng.next() * total;
  for (let i = 0; i < pool.length; i++) { r -= weights[i]; if (r <= 0) return pool[i]; }
  return pool[0];
}

/** Simulate a match. Deterministic for the same seed. */
export function simulateMatch(fixture: Fixture, ctx: SimContext, rng: RNG): MatchResult {
  const events: MatchEvent[] = [];
  const adv = ctx.neutral ? 1 : (ctx.homeAdvantage ?? 1.07);
  const xgH = xgFor(ctx.home, ctx.away, adv);
  const xgA = xgFor(ctx.away, ctx.home, 1);
  let hg = poisson(xgH, rng);
  let ag = poisson(xgA, rng);
  const homePlayers = ctx.homePlayers ?? [];
  const awayPlayers = ctx.awayPlayers ?? [];
  const focusSide: 'home' | 'away' | null = ctx.focusClubId ? (fixture.homeId === ctx.focusClubId ? 'home' : fixture.awayId === ctx.focusClubId ? 'away' : null) : null;
  const focus = ctx.focusPlayerId
    ? (() => {
        const rating = ctx.focusPlayerRating ?? 70;
        const ch = goalInvolvementChance(rating, ctx.focusPlayerPosition ?? 'ST', ctx.focusPlayerClass);
        if (ctx.focusPlayerYouth) return { goal: ch.goal * 0.55, assist: ch.assist * 0.55 };
        return { goal: ch.goal, assist: ch.assist };
      })()
    : null;
  // Focus player involvement: the class tier sets the chance that the career player is
  // involved (scores or assists) in this match. The roll happens once per match: if it
  // succeeds, one of his club's goals is credited to him (scorer or provider) - or, if
  // his club scores none, he produces a solo moment. A Legendary player is involved in
  // almost every match.
  let focusInvolvedThisMatch = false;
  if (focus && focusSide && ctx.focusPlayerId && !ctx.focusPlayerYouth) {
    focusInvolvedThisMatch = rng.chance(focus.goal + focus.assist - focus.goal * focus.assist);
  }
  const addGoals = (n: number, side: 'home' | 'away') => {
    const clubId = side === 'home' ? fixture.homeId : fixture.awayId;
    const players = side === 'home' ? homePlayers : awayPlayers;
    for (let i = 0; i < n; i++) {
      const minute = rng.int(2, 90);
      const isPen = rng.chance(0.11);
      if (focus && focusSide === side && ctx.focusPlayerId && !ctx.focusPlayerYouth && focusInvolvedThisMatch) {
        focusInvolvedThisMatch = false;
        const g = focus.goal, a = focus.assist;
        const r = rng.next();
        if (r < g * 0.62) {
          // focus player scores
          const assister = rng.chance(0.7) ? pickAssister(players, ctx.focusPlayerId, rng) : null;
          events.push({ minute, type: isPen ? 'penalty_goal' : 'goal', clubId, playerId: ctx.focusPlayerId, playerName: ctx.focusPlayerName ?? 'Focus', text: isPen ? `${ctx.focusPlayerName} converts from the spot!` : `${ctx.focusPlayerName} scores${assister ? ` (assist: ${assister.name})` : ''}.` });
          if (assister) events.push({ minute, type: 'assist', clubId, playerId: assister.id, playerName: assister.name, text: `Assist: ${assister.name}` });
          continue;
        }
        if (r < g * 0.62 + a * 0.72) {
          // focus player assists
          const scorer = pickScorer(side === 'home' ? ctx.home : ctx.away, players.filter((p) => p.id !== ctx.focusPlayerId), rng);
          events.push({ minute, type: 'goal', clubId, playerId: scorer?.id, playerName: scorer?.name ?? 'Unknown', text: `${scorer?.name} scores (assist: ${ctx.focusPlayerName}).` });
          events.push({ minute, type: 'assist', clubId, playerId: ctx.focusPlayerId, playerName: ctx.focusPlayerName ?? 'Focus', text: `Assist: ${ctx.focusPlayerName}` });
          continue;
        }
      }
      const scorer = pickScorer(side === 'home' ? ctx.home : ctx.away, players, rng);
      const assister = rng.chance(0.72) ? pickAssister(players, scorer?.id, rng) : null;
      events.push({
        minute, type: isPen ? 'penalty_goal' : 'goal', clubId, playerId: scorer?.id, playerName: scorer?.name ?? 'Unknown',
        text: isPen ? `${scorer?.name} converts from the spot!` : `${scorer?.name} scores${assister ? ` (assist: ${assister.name})` : ''}.`,
      });
      if (assister) events.push({ minute, type: 'assist', clubId, playerId: assister.id, playerName: assister.name, text: `Assist: ${assister.name}` });
    }
  };
  addGoals(hg, 'home');
  addGoals(ag, 'away');
  // A legend can also create a goal out of nothing when his team did not score at all.
  if (focus && focusSide && ctx.focusPlayerId && !ctx.focusPlayerYouth && focusInvolvedThisMatch) {
    focusInvolvedThisMatch = false;
    const teamGoals = focusSide === 'home' ? hg : ag;
    if (teamGoals === 0) {
      const minute = rng.int(5, 88);
      events.push({ minute, type: 'goal', clubId: ctx.focusClubId!, playerId: ctx.focusPlayerId, playerName: ctx.focusPlayerName ?? 'Focus', text: `${ctx.focusPlayerName} scores out of nothing!` });
      if (focusSide === 'home') hg += 1; else ag += 1;
    }
  }
  // a couple of colour events
  for (let i = 0; i < rng.int(0, 3); i++) {
    const side = rng.chance(0.5) ? 'home' : 'away';
    const players = side === 'home' ? homePlayers : awayPlayers;
    const p = players.length ? rng.pick(players) : null;
    events.push({ minute: rng.int(10, 88), type: rng.chance(0.12) ? 'red' : 'yellow', clubId: side === 'home' ? fixture.homeId : fixture.awayId, playerId: p?.id, playerName: p?.name, text: `${p?.name ?? 'A player'} is booked.` });
  }
  // injury chance on the focus player (handled by caller) - just emit event if requested
  events.sort((a, b) => a.minute - b.minute);

  let homePens: number | undefined;
  let awayPens: number | undefined;
  if (ctx.knockout && hg === ag) {
    // penalty shootout
    let hp = 0; let ap = 0;
    for (let round = 0; round < 5; round++) { if (rng.chance(0.76)) hp++; if (rng.chance(0.76)) ap++; }
    while (hp === ap) { if (rng.chance(0.74)) hp++; if (rng.chance(0.74)) ap++; }
    homePens = hp; awayPens = ap;
    events.push({ minute: 120, type: 'penalty_goal', clubId: hp > ap ? fixture.homeId : fixture.awayId, text: `Penalty shootout: ${hp}-${ap}` });
  }

  // Focus player performance
  let playerRating: number | undefined;
  let playerGoals = 0;
  let playerAssists = 0;
  let playerMinutes = 90;
  let playerOfMatch: string | undefined;
  if (ctx.focusClubId) {
    const isHome = fixture.homeId === ctx.focusClubId;
    const gf = isHome ? hg : ag; const ga = isHome ? ag : hg;
    const win = gf > ga; const draw = gf === ga;
    // events credited to the focus player by id/name
    if (ctx.focusPlayerId) {
      playerGoals = events.filter((e) => e.playerId === ctx.focusPlayerId && (e.type === 'goal' || e.type === 'penalty_goal')).length;
      playerAssists = events.filter((e) => e.playerId === ctx.focusPlayerId && e.type === 'assist').length;
    }
    const classBonus = ctx.focusPlayerClass === 'Legendary Class' ? 0.35 : ctx.focusPlayerClass === 'World Class' ? 0.2 : 0;
    const base = 6.0 + (win ? 0.55 : draw ? 0.1 : -0.35) + playerGoals * 0.95 + playerAssists * 0.55 + classBonus;
    const perf = clamp(base + (ctx.focusPlayerRating ? (ctx.focusPlayerRating - 70) * 0.035 : 0) + rng.float(-0.45, 0.55), 4.2, 10);
    playerRating = Math.round(perf * 10) / 10;
    if (playerGoals >= 2 || (playerGoals === 1 && playerRating >= 8.0)) playerOfMatch = ctx.focusPlayerName;
  }

  const narrative = buildNarrative(fixture, hg, ag, homePens, awayPens, ctx, events, rng);
  const attendance = ctx.neutral ? 65000 : Math.round((ctx.attendanceBase ?? 38000) * rng.float(0.82, 1.0));

  return {
    fixtureId: fixture.id, competitionId: fixture.competitionId, homeId: fixture.homeId, awayId: fixture.awayId,
    homeGoals: hg, awayGoals: ag, homePens, awayPens, events, playerRating, playerGoals, playerAssists, playerMinutes,
    attendance, playerOfMatch, narrative,
  };
}

function buildNarrative(fixture: Fixture, hg: number, ag: number, hp: number | undefined, ap: number | undefined, ctx: SimContext, events: MatchEvent[], rng: RNG): string {
  const winners = events.filter((e) => e.type === 'goal' || e.type === 'penalty_goal');
  const first = winners[0];
  const score = `${ctx.homeName ?? fixture.homeId} ${hg}-${ag} ${ctx.awayName ?? fixture.awayId}`;
  const templates = [
    `${score}. ${first ? `${first.playerName} broke the deadlock in the ${first.minute}th minute.` : 'A cagey contest finished level.'}`,
    `${score}. ${hg + ag >= 5 ? 'A seven-goal thriller!' : hg + ag <= 1 ? 'A tight, tactical affair.' : 'End-to-end football.'} ${first ? `First blood to ${first.playerName}.` : ''}`,
    `${score}. ${hg > ag ? 'The hosts' : ag > hg ? 'The visitors' : 'Both sides'} ${hg === ag ? 'shared the spoils' : 'took the points'}${hp !== undefined ? ` after a ${hp}-${ap} shootout.` : '.'}`,
  ];
  return rng.pick(templates).trim();
}

/** Update a league table from a result. */
export function applyResultToTable(table: LeagueTableRow[], result: MatchResult): LeagueTableRow[] {
  return table.map((row) => {
    if (row.clubId !== result.homeId && row.clubId !== result.awayId) return row;
    const isHome = row.clubId === result.homeId;
    const gf = isHome ? result.homeGoals : result.awayGoals;
    const ga = isHome ? result.awayGoals : result.homeGoals;
    const won = gf > ga; const drawn = gf === ga;
    const next: LeagueTableRow = {
      ...row, played: row.played + 1, gf: row.gf + gf, ga: row.ga + ga,
      won: row.won + (won ? 1 : 0), drawn: row.drawn + (drawn ? 1 : 0), lost: row.lost + (!won && !drawn ? 1 : 0),
      points: row.points + (won ? 3 : drawn ? 1 : 0),
      form: [...row.form, (won ? 'W' : drawn ? 'D' : 'L') as 'W' | 'D' | 'L'].slice(-5),
    };
    return next;
  });
}

/** Result helper for the managed club. */
export function resultFor(result: MatchResult, clubId: string): 'W' | 'D' | 'L' {
  const isHome = result.homeId === clubId;
  const gf = isHome ? result.homeGoals : result.awayGoals;
  const ga = isHome ? result.awayGoals : result.homeGoals;
  if (result.homePens !== undefined) {
    const wonPens = isHome ? result.homePens > (result.awayPens ?? 0) : (result.awayPens ?? 0) > result.homePens;
    return wonPens ? 'W' : 'L';
  }
  return gf > ga ? 'W' : gf === ga ? 'D' : 'L';
}
