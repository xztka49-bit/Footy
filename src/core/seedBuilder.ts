/* ============================================================================
 * Seed builder: raw JSON -> normalized SeedData (players, clubs, leagues,
 * skills, agents, economy tables, OCR audit).
 * ========================================================================== */
import type { ClubDef, DataAudit, LeagueDef, OcrFix, RawSeed, SeedData, SeedPlayer } from './types';
import { AGENT_DEFS, ALL_ABILITIES, ECONOMY, LEAGUE_DEFS, SKILL_DEFS } from './constants';
import {
  buildManualChecklist, buildStats, classForRating, hashString, normalizeAgentName, normalizeClubName,
  normalizeGrowthBrackets, normalizeLeagueName, normalizePlayers,
} from './normalize';

const CLUB_COLORS: [string, string][] = [
  ['#c8102e', '#ffffff'], ['#1b458f', '#ffffff'], ['#034694', '#ffffff'], ['#6cabdd', '#1c2c5b'], ['#da291c', '#fbe122'],
  ['#132257', '#ffffff'], ['#f36c21', '#000000'], ['#7a263a', '#ffffff'], ['#004d98', '#a50044'], ['#a50044', '#004d98'],
  ['#ffffff', '#004d98'], ['#0067b1', '#000000'], ['#000000', '#e30613'], ['#fb090b', '#000000'], ['#1a2f48', '#ffffff'],
  ['#d20515', '#0066b2'], ['#fde100', '#000000'], ['#004b9a', '#ffffff'], ['#e1000f', '#ffffff'], ['#005ca9', '#ffffff'],
  ['#091c3e', '#ffffff'], ['#2faee0', '#ffffff'], ['#ce1126', '#ffffff'], ['#c8102e', '#000000'], ['#004170', '#ffffff'],
  ['#fdb913', '#000000'], ['#8b0000', '#ffffff'], ['#5a2d81', '#ffffff'], ['#ffcc00', '#000000'], ['#00843d', '#ffffff'],
];

/** Top-flight clubs per league in the 300-player sample. */
const LEAGUE_CLUB_NAMES: Record<string, string[]> = {
  PL: ['Arsenal', 'Aston Villa', 'Brighton', 'Chelsea', 'Everton', 'Leicester City', 'Liverpool', 'Manchester City', 'Manchester United', 'Newcastle United', 'Southampton', 'Tottenham', 'West Ham', 'Wolves'],
  LL: ['Athletic Bilbao', 'Atlético Madrid', 'Barcelona', 'Mallorca', 'Real Betis', 'Real Madrid', 'Real Sociedad', 'Sevilla', 'Valencia'],
  SA: ['AC Milan', 'AS Roma', 'Atalanta', 'Fiorentina', 'Inter Milan', 'Juventus', 'Lazio', 'Napoli', 'Palermo', 'Parma', 'Torino'],
  BL: ['Bayer Leverkusen', 'Bayern Munich', 'Borussia Dortmund', 'Borussia Mönchengladbach', 'Eintracht Frankfurt', 'Hamburg', 'Kaiserslautern', 'RB Leipzig', 'Schalke 04', 'Werder Bremen', 'Wolfsburg'],
  L1: ['Bordeaux', 'Guingamp', 'Lens', 'Lille', 'Lyon', 'Marseille', 'Monaco', 'Nice', 'PSG', 'Rennes'],
};

/** Historical / filler clubs used to reach each league's required size (20/18). */
const FILLER_CLUBS: Record<string, string[]> = {
  PL: ['Blackburn Rovers', 'Bolton Wanderers', 'Charlton Athletic', 'Fulham', 'Leeds United', 'Middlesbrough', 'Portsmouth', 'Sunderland', 'West Bromwich Albion', 'Wigan Athletic'],
  LL: ['Celta Vigo', 'Deportivo La Coruña', 'Espanyol', 'Getafe', 'Málaga', 'Osasuna', 'Racing Santander', 'Real Valladolid', 'Real Zaragoza', 'Sporting Gijón'],
  SA: ['Bologna', 'Cagliari', 'Chievo', 'Empoli', 'Genoa', 'Lecce', 'Livorno', 'Reggina', 'Sampdoria', 'Siena', 'Udinese'],
  BL: ['Bochum', 'FC Köln', 'Freiburg', 'Hannover 96', 'Hertha BSC', 'Mainz 05', 'Nürnberg', 'Stuttgart', 'Wolfsburg II'],
  L1: ['Auxerre', 'Caen', 'Le Havre', 'Metz', 'Montpellier', 'Nantes', 'Saint-Étienne', 'Sochaux', 'Strasbourg', 'Toulouse', 'Troyes'],
};

const POS_ORDER: Record<string, number> = { GK: 0, CB: 1, LB: 1, RB: 1, CDM: 2, CM: 2, LM: 2, RM: 2, CAM: 3, LW: 4, RW: 4, SS: 4, CF: 5, ST: 5 };

function overallFromAbilities(abilities: Record<string, number>, position: string): number {
  const a = abilities as Record<string, number>;
  const w = position === 'GK'
    ? [['gk_diving', 0.25], ['gk_reflexes', 0.25], ['gk_handling', 0.2], ['gk_arm_movement', 0.2], ['positioning', 0.1]]
    : position === 'CB' || position === 'LB' || position === 'RB'
      ? [['defending', 0.22], ['tackling', 0.2], ['interceptions', 0.15], ['pace', 0.15], ['strength', 0.12], ['heading', 0.08], ['stamina', 0.08]]
      : position === 'CDM' || position === 'CM'
        ? [['short_passing', 0.2], ['long_passing', 0.12], ['vision', 0.12], ['stamina', 0.16], ['tackling', 0.12], ['interceptions', 0.1], ['dribbling', 0.08], ['long_shots', 0.05], ['penalties', 0.05]]
        : position === 'CAM'
          ? [['short_passing', 0.18], ['vision', 0.16], ['creativity', 0.16], ['dribbling', 0.16], ['shooting', 0.12], ['long_shots', 0.1], ['pace', 0.07], ['penalties', 0.05]]
          : [['shooting', 0.24], ['pace', 0.2], ['positioning', 0.16], ['dribbling', 0.14], ['heading', 0.08], ['penalties', 0.06], ['long_shots', 0.06], ['stamina', 0.06]];
  let sum = 0;
  let wsum = 0;
  for (const [k, wt] of w as [string, number][]) { sum += (a[k] ?? 50) * wt; wsum += wt; }
  return Math.round(sum / wsum);
}

function genId(prefix: string, name: string): string {
  return `${prefix}_${hashString(name).toString(36).toUpperCase().slice(0, 6)}`;
}

export function buildSeed(raw: RawSeed): SeedData {
  const fixes: OcrFix[] = [];

  // 1) progression + growth brackets
  const brackets = normalizeGrowthBrackets(raw.progressionSystem.npcAutoGrowthByAge, fixes);
  const progression = { ...raw.progressionSystem, npcAutoGrowthByAge: brackets };

  // 2) players
  const players = normalizePlayers(raw.players, raw.classTiers, fixes);

  // 3) clubs (from players) + fillers
  const clubs: ClubDef[] = [];
  const clubByName = new Map<string, ClubDef>();
  const leagueById = new Map<string, LeagueDef>(LEAGUE_DEFS.map((l) => [l.id, l]));

  const registerClub = (name: string, leagueId: string, isGenerated: boolean) => {
    const key = `${leagueId}:${name}`;
    if (clubByName.has(key)) return clubByName.get(key)!;
    const idx = clubs.length;
    const club: ClubDef = {
      id: genId('CL', key), name, leagueId, strength: 50, reputation: 50, budgetM: 20,
      stadiumCapacity: 30000, ticketPrice: ECONOMY.homeTicketBase, colors: CLUB_COLORS[idx % CLUB_COLORS.length],
      isTopClub: false, squadIds: [], isGenerated,
    };
    clubs.push(club);
    clubByName.set(key, club);
    return club;
  };

  // Player-backed clubs are assigned to the league of their registered name (authoritative),
  // because the uploaded JSON contains club/league mislabels (e.g. Borussia Dortmund listed under La Liga).
  const CLUB_LEAGUE_OVERRIDE: Record<string, string> = {
    'Borussia Dortmund': 'BL', 'Bayern Munich': 'BL', 'Bayer Leverkusen': 'BL', 'Schalke 04': 'BL', 'Werder Bremen': 'BL',
    'Wolfsburg': 'BL', 'Hamburg': 'BL', 'Kaiserslautern': 'BL', 'Borussia Mönchengladbach': 'BL', 'Eintracht Frankfurt': 'BL',
    'Mallorca': 'LL', 'Athletic Bilbao': 'LL', 'Real Betis': 'LL', 'Real Sociedad': 'LL', 'Valencia': 'LL', 'Sevilla': 'LL',
    'Villarreal': 'LL', 'Real Madrid': 'LL', 'Barcelona': 'LL', 'Atlético Madrid': 'LL',
    'PSG': 'L1', 'Lyon': 'L1', 'Marseille': 'L1', 'Monaco': 'L1', 'Lille': 'L1', 'Nice': 'L1', 'Rennes': 'L1', 'Lens': 'L1', 'Bordeaux': 'L1', 'Guingamp': 'L1',
    'AC Milan': 'SA', 'Inter Milan': 'SA', 'Juventus': 'SA', 'Napoli': 'SA', 'AS Roma': 'SA', 'Lazio': 'SA', 'Atalanta': 'SA',
    'Fiorentina': 'SA', 'Palermo': 'SA', 'Parma': 'SA', 'Torino': 'SA',
    'Arsenal': 'PL', 'Chelsea': 'PL', 'Liverpool': 'PL', 'Manchester United': 'PL', 'Manchester City': 'PL', 'Tottenham': 'PL',
    'Newcastle United': 'PL', 'Aston Villa': 'PL', 'Everton': 'PL', 'Leicester City': 'PL', 'Brighton': 'PL', 'Southampton': 'PL', 'West Ham': 'PL', 'Wolves': 'PL',
  };
  for (const p of players) {
    const lid = CLUB_LEAGUE_OVERRIDE[p.club] ?? p.leagueId;
    if (lid !== p.leagueId) {
      fixes.push({ id: `fix-club-league-${p.id}`, scope: 'players', field: 'league', recordId: p.id, before: p.league, after: leagueById.get(lid)?.name ?? lid, reason: `Club "${p.club}" is registered in a different league in the source JSON`, severity: 'warning', autoFixed: true });
      p.leagueId = lid;
      p.league = leagueById.get(lid)?.name ?? p.league;
    }
    const club = registerClub(p.club, p.leagueId, false);
    p.clubId = club.id;
    club.squadIds.push(p.id);
  }

  // Complete each league to its 2026 size (20/20/20/18/18); fillers become isGenerated clubs.
  for (const league of LEAGUE_DEFS) {
    const inLeague = clubs.filter((c) => c.leagueId === league.id);
    let need = league.teams - inLeague.length;
    const candidates = [...(FILLER_CLUBS[league.id] ?? []), ...(LEAGUE_CLUB_NAMES[league.id] ?? [])];
    // historic clubs that were relegated before the end of the 2002-2026 window are not added for 2002
    const HISTORIC_PRE_2002 = new Set(['Deportivo La Coruña', 'Sporting Gijón', 'Racing Santander', 'Empoli', 'Siena', 'Livorno', 'Reggina', 'Bochum', 'Wolfsburg II', 'Troyes', 'Sochaux', 'Le Havre', 'Metz']);
    for (const name of candidates) {
      if (need <= 0) break;
      if (HISTORIC_PRE_2002.has(name)) continue;
      const key = `${league.id}:${name}`;
      if (clubByName.has(key)) continue;
      registerClub(name, league.id, true);
      need--;
    }
    // If still short, generate numbered clubs.
    let n = 1;
    while (need > 0) {
      const name = `Gen. ${league.countryCode} Club ${n++}`;
      if (!clubByName.has(`${league.id}:${name}`)) { registerClub(name, league.id, true); need--; }
    }
  }

  // Make sure each league has the right number of clubs: demote the weakest surplus clubs to the second tier.
  const drop = new Set<ClubDef>();
  for (const league of LEAGUE_DEFS) {
    const inLeague = clubs.filter((c) => c.leagueId === league.id && !drop.has(c));
    if (inLeague.length <= league.teams) continue;
    const strengthOf = (c: ClubDef) => {
      const sq = players.filter((p) => p.clubId === c.id).map((p) => p.rating).sort((a, b) => b - a).slice(0, 11);
      return sq.length ? sq.reduce((s, r) => s + r, 0) / sq.length : 0;
    };
    const surplus = [...inLeague].sort((a, b) => strengthOf(a) - strengthOf(b)).slice(0, inLeague.length - league.teams);
    for (const c of surplus) {
      const hasPlayers = players.some((p) => p.clubId === c.id);
      if (!hasPlayers) { drop.add(c); continue; } // empty filler duplicate: drop entirely
      c.leagueId = `${league.id}2`;
      for (const p of players) if (p.clubId === c.id) { p.leagueId = c.leagueId; p.league = `${league.name} (Tier 2)`; }
    }
  }
  if (drop.size) {
    for (const c of drop) { clubs.splice(clubs.indexOf(c), 1); clubByName.delete(`${c.leagueId}:${c.name}`); }
  }

  // 4) Fill squads so every club has >= 18 players and at least 2 GKs; generated players inherit club strength.
  const SQUAD_MIN = 18;
  const genPlayers: SeedPlayer[] = [];
  const newClubStrength = new Map<string, number>();
  for (const club of clubs) {
    const squad = players.filter((p) => p.clubId === club.id);
    const gks = squad.filter((p) => p.position === 'GK');
    const avg = squad.length ? squad.reduce((s, p) => s + p.rating, 0) / squad.length : 0;
    const base = club.isGenerated ? 58 + (hashString(club.name) % 14) : Math.max(52, Math.round(avg));
    let seq = 1;
    const needGk = Math.max(0, 2 - gks.length);
    const needTotal = Math.max(0, SQUAD_MIN - squad.length);
    for (let i = 0; i < needGk + needTotal; i++) {
      const isGk = i < needGk;
      const position = isGk ? 'GK' : ['CB', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CM', 'CAM', 'LW', 'RW', 'ST', 'ST', 'CB', 'CM', 'ST', 'RW', 'LB', 'CAM'][(seq - 1) % 18];
      const id = `G${club.id.slice(-3)}${String(seq).padStart(2, '0')}`;
      const rating = Math.max(48, Math.min(84, base - 6 + (hashString(id) % 9)));
      const abilities = {} as Record<string, number>;
      for (const k of ALL_ABILITIES) {
        const off = (hashString(id + k) % 13) - 6;
        let v = rating + off;
        if (k.startsWith('gk_')) v = isGk ? rating + off : Math.max(8, Math.round(rating * 0.22) + off);
        if (isGk && !k.startsWith('gk_') && k !== 'positioning') v = Math.max(25, Math.round(rating * 0.6) + off);
        abilities[k] = Math.max(15, Math.min(90, v));
      }
      const age = 18 + (hashString(id + 'age') % 12);
      const potential = Math.min(92, rating + 3 + (hashString(id + 'pot') % 12));
      const cls = classForRating(rating, raw.classTiers);
      const peak = classForRating(potential, raw.classTiers);
      const gp: SeedPlayer = {
        id, name: `Academy ${position} ${club.name.split(' ')[0].slice(0, 4)} #${seq}`, position, club: club.name, league: leagueById.get(club.leagueId)?.name ?? `${club.leagueId} (Tier 2)`,
        clubId: club.id, leagueId: club.leagueId, debutYear: 2002, startingAge: age, baseAge: age, rating, class: cls,
        potential, primeStartYear: 2002 + Math.max(0, 25 - age), primeEndYear: 2002 + Math.max(3, 29 - age), peakClass: peak,
        declineStartAge: 31 + (hashString(id + 'dec') % 4), xp: 0, xpToNextLevel: 1000, availableAbilityPoints: 0,
        abilities: abilities as any, preferredFoot: 'Right', nationality: leagueById.get(club.leagueId)?.country ?? 'England', jersey: 30 + seq,
        skillPool: [], generated: true,
      } as any;
      genPlayers.push(gp);
      club.squadIds.push(id);
      seq++;
    }
    newClubStrength.set(club.id, base);
  }
  // Generated players follow a demoted club's league label.
  for (const gp of genPlayers) {
    const c = clubs.find((x) => x.id === gp.clubId);
    if (c && c.leagueId.endsWith('2')) { gp.leagueId = c.leagueId; gp.league = `${leagueById.get(c.leagueId.slice(0, -1))?.name ?? c.leagueId} (Tier 2)`; }
  }
  const allPlayers = [...players, ...genPlayers];

  // 5) club meta
  for (const club of clubs) {
    const squad = allPlayers.filter((p) => p.clubId === club.id).sort((a, b) => b.rating - a.rating);
    const top11 = squad.slice(0, 11);
    const strength = Math.round(top11.reduce((s, p) => s + p.rating, 0) / Math.max(1, top11.length));
    const league = leagueById.get(club.leagueId)!;
    club.strength = strength;
    club.reputation = Math.max(35, Math.min(99, Math.round(strength + (hashString(club.name) % 6))));
    club.budgetM = Math.max(5, Math.round(Math.pow(Math.max(0, strength - 50) / 10, 1.8) * 4 + 8));
    club.stadiumCapacity = 12000 + (hashString(club.id + 'cap') % 18000) + Math.max(0, strength - 60) * 1400;
    if (strength >= 82) { club.stadiumCapacity = Math.max(club.stadiumCapacity, 60000); club.budgetM += 40; }
    club.ticketPrice = ECONOMY.homeTicketBase + Math.round((club.reputation - 60) * 0.35);
    club.isTopClub = strength >= 82 || club.reputation >= 88;
    // keep squads sorted GK first
    club.squadIds = squad.sort((a, b) => (POS_ORDER[a.position] ?? 9) - (POS_ORDER[b.position] ?? 9) || b.rating - a.rating).map((p) => p.id);
  }

  // Ensure each league's top flight has exactly league.teams distinct clubs:
  // player-backed clubs are strongest; generated filler clubs fill the remaining slots, and the weakest
  // surplus generated clubs are demoted to the second tier (id "<league>2").
  for (const league of LEAGUE_DEFS) {
    const inLeague = clubs.filter((c) => c.leagueId === league.id);
    if (inLeague.length <= league.teams) continue;
    const surplus = [...inLeague].sort((a, b) => Number(!!a.isGenerated) - Number(!!b.isGenerated) || a.strength - b.strength).slice(0, inLeague.length - league.teams);
    for (const c of surplus) {
      if (!c.isGenerated) continue; // never demote a real club from the source data
      c.leagueId = `${league.id}2`;
    }
  }

  // 6) agents (normalize OCR) + auto-generated fallback agents
  const agents = AGENT_DEFS.map((a) => ({ ...a, name: normalizeAgentName(a.name) }));
  for (let i = 1; i <= 12; i++) {
    const first = ['Marco', 'Luca', 'Diego', 'Henrik', 'Ousmane', 'Tomas', 'Rafael', 'Milos', 'Karim', 'Anders', 'Paulo', 'Sven'][i - 1];
    const last = ['Ventura', 'Keller', 'Moretti', 'Lindqvist', 'Traoré', 'Novak', 'Mendes Jr.', 'Petrović', 'Benali', 'Holm', 'Ferreira', 'Berger'][i - 1];
    const h = hashString(first + last);
    agents.push({
      id: `AGX${String(i).padStart(2, '0')}`, name: `${first} ${last}`, power: 55 + (h % 22), feePct: 4 + (h % 4),
      region: ['Italy', 'Germany', 'Spain', 'Sweden', 'France', 'Czechia', 'Brazil', 'Serbia', 'Morocco', 'Norway', 'Portugal', 'Austria'][i - 1],
      tier: 'Rising', style: 'Auto-generated fallback agent', autoGenerated: true,
    });
  }

  // 7) Burmese labels with OCR/label checks
  const burmeseLabels = { ...(raw.abilityLabelsBurmese as Record<string, string>) } as Record<string, string>;
  if (burmeseLabels.free_kick === 'Freekick') {
    fixes.push({ id: 'fix-label-free_kick', scope: 'labels', field: 'abilityLabelsBurmese.free_kick', recordId: 'free_kick', before: 'Freekick', after: 'အခခမဲ့ကန်ဘော (manual)', reason: 'Untranslated English label', severity: 'info', autoFixed: false });
  }

  // 8) stats + checklist
  const clubsWithoutGk = clubs.filter((c) => !allPlayers.some((p) => p.clubId === c.id && p.position === 'GK')).length;
  const stats = buildStats(allPlayers, clubs.length, clubsWithoutGk);
  // Per-league stats keyed by league id (PL/LL/SA/BL/L1) so they reconcile with clubsByLeague.
  const leagueCounts: Record<string, number> = {};
  for (const p of allPlayers) leagueCounts[p.leagueId] = (leagueCounts[p.leagueId] ?? 0) + 1;
  stats.leagues = leagueCounts;
  const audit: DataAudit = {
    generatedAt: new Date().toISOString(),
    totalPlayers: allPlayers.length, totalClubs: clubs.length, totalLeagues: LEAGUE_DEFS.length,
    fixes, manualChecklist: buildManualChecklist(fixes, stats, clubs.length), stats,
  };
  const fixRef = audit.manualChecklist.find((c) => c.id === 'chk-clubs-without-gk');
  if (fixRef) fixRef.issue = `${clubsWithoutGk} of ${clubs.length} clubs have no goalkeeper in the seed.`;

  return {
    meta: { ...raw.meta, totalPlayers: allPlayers.length },
    classTiers: raw.classTiers,
    progression,
    tsShop: raw.timeSkipTokenShop,
    burmeseLabels: burmeseLabels as any,
    players: allPlayers,
    clubs, leagues: LEAGUE_DEFS, skills: SKILL_DEFS, agents, audit,
    version: raw.meta.version ?? '3.0',
  };
}

export function overallFor(player: { abilities: Record<string, number>; position: string }): number {
  return overallFromAbilities(player.abilities, player.position);
}

export function classColor(seed: SeedData, rating: number): string {
  for (const t of seed.classTiers) if (rating >= t.minRating && rating <= t.maxRating) return t.color;
  return '#94a3b8';
}
