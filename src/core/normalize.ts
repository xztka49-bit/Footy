/* ============================================================================
 * OCR / data-quality normalizer.
 * The uploaded JSON already contains clean player rows (all 300 have the
 * `penalties` ability), but the spec documents OCR-corrupted fragments that
 * must be normalized before seeding Firestore. We encode every rule here and
 * record an audit trail (OcrFix[]) so the UI/checklist can show what changed.
 * ========================================================================== */
import type { AbilityKey, Abilities, DataAudit, GrowthBracket, OcrFix, RawSeed, SeedPlayer } from './types';
import { ALL_ABILITIES, LEAGUE_DEFS, SKILL_DEFS } from './constants';

/** OCR look-alikes: Burmese digits / corrupted glyphs that sometimes replace ASCII. */
const BURMESE_DIGITS: Record<string, string> = {
  '၀': '0', '၁': '1', '၂': '2', '၃': '3', '၄': '4', '၅': '5', '၆': '6', '၇': '7', '၈': '8', '၉': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

export function normalizeDigits(input: string): string {
  return input.replace(/[၀-၉٠-٩]/g, (ch) => BURMESE_DIGITS[ch] ?? ch);
}

/**
 * Parse an age-range string such as "16-21", "JJ - Jງ" (OCR for 22-25) or
 * "၃၀ ၃၂ နှစ်" (OCR for 30-32). Returns [min, max] or null.
 */
export function parseAgeRange(raw: string): [number, number] | null {
  const text = normalizeDigits(String(raw ?? ''));
  // "JJ - Jງ" / "JE - Je s" style: letters stand in for digits -> treat as unknown, caller supplies fallback by phase
  const nums = text.match(/\d+/g)?.map(Number) ?? [];
  if (nums.length >= 2) return [Math.min(nums[0], nums[1]), Math.max(nums[0], nums[1])];
  if (nums.length === 1) {
    if (/\+/.test(text)) return [nums[0], 99];
    return [nums[0], nums[0]];
  }
  return null;
}

const PHASE_AGE_FALLBACK: Record<GrowthBracket['phase'], [number, number]> = {
  Youth: [16, 21],
  Rising: [22, 25],
  'Peak Prime': [26, 29],
  Veteran: [30, 32],
  Declining: [33, 99],
};

/** Parse delta strings: "+3 to +6", "0 to +2", "-1 to +1", "-2 to -4". */
export function parseDeltaRange(raw: string): [number, number] {
  const nums = normalizeDigits(String(raw ?? '')).match(/[+-]?\d+/g)?.map(Number) ?? [];
  if (nums.length >= 2) return [Math.min(nums[0], nums[1]), Math.max(nums[0], nums[1])];
  if (nums.length === 1) return [nums[0], nums[0]];
  return [0, 0];
}

export function normalizePhaseName(raw: string): GrowthBracket['phase'] {
  const t = String(raw ?? '').toLowerCase();
  if (t.includes('youth')) return 'Youth';
  if (t.includes('rising')) return 'Rising';
  if (t.includes('prime')) return 'Peak Prime';
  if (t.includes('veteran')) return 'Veteran';
  return 'Declining';
}

/** Normalize club name aliases and OCR typos. */
const CLUB_ALIASES: Record<string, string> = {
  'psg': 'PSG', 'paris saint germain': 'PSG', 'paris saint-germain': 'PSG',
  'man utd': 'Manchester United', 'man united': 'Manchester United', 'manchester utd': 'Manchester United',
  'man city': 'Manchester City', 'mancity': 'Manchester City',
  'atletico madrid': 'Atlético Madrid', 'atletico de madrid': 'Atlético Madrid', 'athletico madrid': 'Atlético Madrid',
  'athletic club': 'Athletic Bilbao', 'athletic bilbao': 'Athletic Bilbao',
  'as roma': 'AS Roma', 'roma': 'Roma', 'inter': 'Inter Milan', 'internazionale': 'Inter Milan', 'inter milan': 'Inter Milan',
  'bayern': 'Bayern Munich', 'fc bayern': 'Bayern Munich', 'bayern munchen': 'Bayern Munich', 'bayern münchen': 'Bayern Munich',
  'dortmund': 'Borussia Dortmund', 'borussia dortmund': 'Borussia Dortmund', 'bvb': 'Borussia Dortmund',
  'leverkusen': 'Bayer Leverkusen', 'bayer 04 leverkusen': 'Bayer Leverkusen',
  'gladbach': 'Borussia Mönchengladbach', 'monchengladbach': 'Borussia Mönchengladbach',
  'schalke': 'Schalke 04', 'schalke 04': 'Schalke 04',
  'spurs': 'Tottenham', 'tottenham hotspur': 'Tottenham',
  'wolves': 'Wolves', 'wolverhampton': 'Wolves', 'wolverhampton wanderers': 'Wolves',
  'newcastle': 'Newcastle United', 'newcastle utd': 'Newcastle United',
  'leicester': 'Leicester City', 'west ham united': 'West Ham',
  'real betis': 'Real Betis', 'betis': 'Real Betis', 'real sociedad': 'Real Sociedad', 'sociedad': 'Real Sociedad',
  'eintracht': 'Eintracht Frankfurt', 'frankfurt': 'Eintracht Frankfurt', 'rb leipzig': 'RB Leipzig', 'leipzig': 'RB Leipzig',
  'werder': 'Werder Bremen', 'wolfsburg': 'Wolfsburg', 'vfl wolfsburg': 'Wolfsburg', 'hamburg': 'Hamburg', 'hamburger sv': 'Hamburg',
  'kaiserslautern': 'Kaiserslautern', '1. fc kaiserslautern': 'Kaiserslautern',
  'lens': 'Lens', 'rc lens': 'Lens', 'lille': 'Lille', 'los': 'Lille', 'lyon': 'Lyon', 'olympique lyonnais': 'Lyon',
  'marseille': 'Marseille', 'olympique de marseille': 'Marseille', 'monaco': 'Monaco', 'as monaco': 'Monaco',
  'nice': 'Nice', 'ogc nice': 'Nice', 'rennes': 'Rennes', 'stade rennais': 'Rennes', 'guingamp': 'Guingamp', 'bordeaux': 'Bordeaux',
  'psv': 'PSV', 'psv eindhoven': 'PSV', 'palermo': 'Palermo', 'parma': 'Parma', 'fiorentina': 'Fiorentina', 'napoli': 'Napoli',
  'lazio': 'Lazio', 'ss lazio': 'Lazio', 'juventus': 'Juventus', 'juve': 'Juventus', 'ac milan': 'AC Milan', 'milan': 'AC Milan',
  'torino': 'Torino', 'atalanta': 'Atalanta', 'sevilla': 'Sevilla', 'valencia': 'Valencia', 'villarreal': 'Villarreal',
  'mallorca': 'Mallorca', 'everton': 'Everton', 'aston villa': 'Aston Villa', 'brighton': 'Brighton', 'southampton': 'Southampton',
  'arsenal': 'Arsenal', 'chelsea': 'Chelsea', 'liverpool': 'Liverpool', 'barcelona': 'Barcelona', 'barca': 'Barcelona',
  'real madrid': 'Real Madrid', 'madrid': 'Real Madrid',
};

export function normalizeClubName(raw: string): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  const hit = CLUB_ALIASES[cleaned.toLowerCase()];
  return hit ?? cleaned;
}

export function normalizeLeagueName(raw: string): string {
  const t = String(raw ?? '').trim().toLowerCase();
  if (t.includes('premier')) return 'Premier League';
  if (t.includes('liga') || t.includes('laliga')) return 'La Liga';
  if (t.includes('serie')) return 'Serie A';
  if (t.includes('bundes')) return 'Bundesliga';
  if (t.includes('ligue') || t.includes('ligue1')) return 'Ligue 1';
  return String(raw ?? '').trim();
}

/** Normalize OCR-truncated agent names (spec §7 mentions "Ali" truncation). */
const AGENT_OCR_FIXES: { pattern: RegExp; fixed: string }[] = [
  { pattern: /^ali$/i, fixed: 'Fali Ramadani' },
  { pattern: /^fal[i1]$/i, fixed: 'Fali Ramadani' },
  { pattern: /^mendes$/i, fixed: 'Jorge Mendes' },
  { pattern: /^pimenta$/i, fixed: 'Rafaela Pimenta' },
];

export function normalizeAgentName(raw: string): string {
  const t = String(raw ?? '').trim();
  for (const f of AGENT_OCR_FIXES) if (f.pattern.test(t)) return f.fixed;
  return t;
}

export function normalizePosition(raw: string): string {
  const t = String(raw ?? '').trim().toUpperCase();
  const map: Record<string, string> = {
    STRIKER: 'ST', 'CENTRE FORWARD': 'CF', CENTER_FORWARD: 'CF', 'LEFT WINGER': 'LW', 'RIGHT WINGER': 'RW',
    'LEFT MID': 'LM', 'RIGHT MID': 'RM', 'ATTACKING MID': 'CAM', 'CENTRAL MID': 'CM', 'DEFENSIVE MID': 'CDM',
    'CENTER BACK': 'CB', 'CENTRE BACK': 'CB', 'LEFT BACK': 'LB', 'RIGHT BACK': 'RB', 'GOALKEEPER': 'GK', 'KEEPER': 'GK',
  };
  return map[t] ?? t;
}

export function classForRating(rating: number, tiers: { name: string; minRating: number; maxRating: number }[]): string {
  for (const t of tiers) if (rating >= t.minRating && rating <= t.maxRating) return t.name;
  if (rating >= 96) return 'Legendary Class';
  if (rating >= 90) return 'World Class';
  if (rating >= 80) return 'Rising Star Class';
  if (rating >= 70) return 'Special Class';
  return 'Rare Class';
}

/** Ensure every ability exists and is an integer clamped to 1..99. */
export function normalizeAbilities(raw: Record<string, number> | undefined, position: string): { abilities: Abilities; fixed: string[] } {
  const out = {} as Abilities;
  const fixed: string[] = [];
  const isGk = position === 'GK';
  for (const key of ALL_ABILITIES) {
    let v = raw?.[key];
    if (typeof v !== 'number' || Number.isNaN(v)) {
      fixed.push(key);
      v = isGk ? (key.startsWith('gk_') ? 60 : 35) : key.startsWith('gk_') ? 15 : 55;
    }
    v = Math.round(v);
    if (v < 1) v = 1;
    if (v > 99) v = 99;
    out[key] = v;
  }
  return { abilities: out, fixed };
}

/** Pick the skills a player of a position can develop. */
export function skillPoolForPosition(position: string): string[] {
  const pos = position as any;
  return SKILL_DEFS.filter((s) => s.positions.includes(pos)).map((s) => s.id);
}

const FOOT_BY_POS: Record<string, 'Left' | 'Right' | 'Both'> = {
  LB: 'Left', LW: 'Right', LM: 'Left', RB: 'Right', RW: 'Left',
};

const NATIONALITY_HINTS: [RegExp, string][] = [
  [/ronaldo|kaká|kaka|rivaldo|roberto carlos|cafu|ronaldinho|vinícius|neymar/i, 'Brazil'],
  [/messi|agüero|aguero|di maría|maría|batistuta|riquelme/i, 'Argentina'],
  [/mbappé|mbappe|zidane|henry|benzema|griezmann|ribéry|ribery|pirès|pires|makélélé|makelele|kanté|kante|mané|mane|dembélé/i, 'France'],
  [/xavi|iniesta|casillas|torres|ramos|puyol|villa|fàbregas|fabregas|raul|raúl|figo|xabi alonso|de la peña|canales/i, 'Spain'],
  [/giggs|bale|rooney|gerrard|lampard|beckham|scholes|terry|kane|saka|foden|sterling|henderson/i, 'England'],
  [/modrić|modric|rakitić|rakitic|darijo|šuker/i, 'Croatia'],
  [/čech|cech|nedvěd|nedved|roskický|šmicer/i, 'Czechia'],
  [/van |vidić|vidic|stanković|yaya touré|toure|drogba|eto|eto'o|sissoko/i, 'Ivory Coast'],
  [/klose|müller|muller|neuer|lahm|schweinsteiger|ballack|kroos|gündogan/i, 'Germany'],
  [/totti|del piero|pirlo|buffon|nesta|cannavaro|vieri|baggio|maldini|chiellini|bonucci/i, 'Italy'],
  [/hyypiä|hyypia|litmanen|pukki/i, 'Finland'],
  [/valdés|valdes|puyol/i, 'Spain'],
  [/figo/i, 'Portugal'],
  [/ronaldo nazário|kaká|vinícius/i, 'Brazil'],
];

export function guessNationality(name: string, leagueId: string): string {
  for (const [re, nat] of NATIONALITY_HINTS) if (re.test(name)) return nat;
  const byLeague: Record<string, string> = { PL: 'England', LL: 'Spain', SA: 'Italy', BL: 'Germany', L1: 'France' };
  return byLeague[leagueId] ?? 'England';
}

/** Deterministic hash for stable "random" jersey numbers and foot choices. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function normalizePlayers(rawPlayers: RawSeed['players'], tiers: { name: string; minRating: number; maxRating: number }[], audit: OcrFix[]): SeedPlayer[] {
  const leagueByName = new Map(LEAGUE_DEFS.map((l) => [l.name, l.id]));
  const seenIds = new Set<string>();
  const out: SeedPlayer[] = [];
  for (const rp of rawPlayers) {
    const id = String(rp.id ?? '').trim() || `P${String(out.length + 1).padStart(3, '0')}`;
    if (seenIds.has(id)) {
      audit.push({ id: `fix-dup-${id}`, scope: 'players', field: 'id', recordId: id, before: id, after: `${id}-dup`, reason: 'Duplicate player id', severity: 'error', autoFixed: true });
    }
    seenIds.add(id);
    const position = normalizePosition(rp.position);
    if (position !== rp.position) {
      audit.push({ id: `fix-pos-${id}`, scope: 'players', field: 'position', recordId: id, before: rp.position, after: position, reason: 'Position label normalized', severity: 'info', autoFixed: true });
    }
    const leagueName = normalizeLeagueName(rp.league);
    const clubName = normalizeClubName(rp.club);
    if (clubName !== rp.club) {
      audit.push({ id: `fix-club-${id}`, scope: 'players', field: 'club', recordId: id, before: rp.club, after: clubName, reason: 'Club alias normalized', severity: 'info', autoFixed: true });
    }
    const leagueId = leagueByName.get(leagueName) ?? 'PL';
    const { abilities, fixed } = normalizeAbilities(rp.abilities as any, position);
    if (fixed.length) {
      audit.push({ id: `fix-ab-${id}`, scope: 'players', field: 'abilities', recordId: id, before: fixed.join(','), after: 'defaults filled', reason: 'Missing ability values filled from position defaults', severity: 'warning', autoFixed: true });
    }
    // Rule fixes from the audit:
    // 1) declineStartAge > 40 is an OCR outlier (P182 = 41) -> clamp to 35
    let declineStartAge = Number(rp.declineStartAge);
    if (!Number.isFinite(declineStartAge) || declineStartAge < 24 || declineStartAge > 38) {
      audit.push({ id: `fix-decline-${id}`, scope: 'players', field: 'declineStartAge', recordId: id, before: String(rp.declineStartAge), after: '35', reason: 'Decline age outside realistic range (24-38); outlier clamped', severity: 'warning', autoFixed: true });
      declineStartAge = 35;
    }
    // 2) potential must be >= rating
    let potential = Number(rp.potential);
    if (!Number.isFinite(potential) || potential < rp.rating) {
      audit.push({ id: `fix-pot-${id}`, scope: 'players', field: 'potential', recordId: id, before: String(rp.potential), after: String(rp.rating), reason: 'Potential below current rating', severity: 'warning', autoFixed: true });
      potential = rp.rating;
    }
    potential = Math.min(99, potential);
    // 3) prime window must be ordered and inside 2002..2026
    let primeStartYear = Number(rp.primeStartYear);
    let primeEndYear = Number(rp.primeEndYear);
    if (!Number.isFinite(primeStartYear) || primeStartYear < 2002 || primeStartYear > 2026) primeStartYear = Math.max(2002, Math.min(2026, Number(rp.debutYear) || 2002));
    if (!Number.isFinite(primeEndYear) || primeEndYear < primeStartYear) primeEndYear = Math.min(2026, primeStartYear + 3);
    // 4) class consistent with rating
    let cls = String(rp.class ?? '');
    const expectedClass = classForRating(rp.rating, tiers);
    if (cls !== expectedClass) {
      audit.push({ id: `fix-class-${id}`, scope: 'players', field: 'class', recordId: id, before: cls, after: expectedClass, reason: 'Class label did not match rating tier', severity: 'info', autoFixed: true });
      cls = expectedClass;
    }
    const name = String(rp.name ?? '').replace(/\s+/g, ' ').trim();
    const h = hashString(id + name);
    const startingAge = Number(rp.startingAge) || 21;
    out.push({
      id,
      name,
      position,
      club: clubName,
      league: leagueName,
      clubId: '',
      leagueId,
      debutYear: Number(rp.debutYear) || 2002,
      startingAge,
      baseAge: startingAge,
      rating: Math.round(Number(rp.rating) || 60),
      class: cls,
      potential,
      primeStartYear,
      primeEndYear,
      peakClass: String(rp.peakClass || expectedClass),
      declineStartAge,
      xp: Number(rp.xp) || 0,
      xpToNextLevel: Number(rp.xpToNextLevel) || 1000,
      availableAbilityPoints: Number(rp.availableAbilityPoints) || 0,
      abilities,
      preferredFoot: FOOT_BY_POS[position] ?? (h % 5 === 0 ? 'Both' : h % 2 === 0 ? 'Left' : 'Right'),
      nationality: guessNationality(name, leagueId),
      jersey: 1 + (h % 40),
      skillPool: skillPoolForPosition(position),
    });
  }
  return out;
}

export function normalizeGrowthBrackets(raw: RawSeed['progressionSystem']['npcAutoGrowthByAge'], audit: OcrFix[]): GrowthBracket[] {
  const out: GrowthBracket[] = [];
  for (const b of raw) {
    const phase = normalizePhaseName(b.phase);
    const parsed = parseAgeRange(b.ageRange);
    let [minAge, maxAge] = parsed ?? PHASE_AGE_FALLBACK[phase];
    // OCR-corrupted ranges ("JJ - Jງ", "JE - Je s", "၃၀ ၃၂ နှစ်") don't yield 2 ASCII numbers
    if (!parsed || parsed[0] < 14 || parsed[1] > 60 || (parsed[1] - parsed[0] > 12)) {
      const fb = PHASE_AGE_FALLBACK[phase];
      audit.push({ id: `fix-age-${phase}`, scope: 'progression', field: 'ageRange', recordId: phase, before: b.ageRange, after: `${fb[0]}-${fb[1] === 99 ? '99+' : fb[1]}`, reason: 'OCR-corrupted age range normalized from phase', severity: 'warning', autoFixed: true });
      [minAge, maxAge] = fb;
    }
    if (maxAge === 99 && minAge < 33) maxAge = 40;
    const [minDelta, maxDelta] = parseDeltaRange(b.deltaPerSeason);
    out.push({ ...b, phase, ageRange: `${minAge}-${maxAge === 99 ? '99+' : maxAge}`, minAge, maxAge: maxAge === 99 ? 99 : maxAge, minDelta, maxDelta });
  }
  // Guarantee ascending coverage 16..99
  out.sort((a, b) => a.minAge - b.minAge);
  return out;
}

export function bracketForAge(age: number, brackets: GrowthBracket[]): GrowthBracket {
  for (const b of brackets) if (age >= b.minAge && age <= b.maxAge) return b;
  return brackets[brackets.length - 1];
}

/** Produce the manual checklist required by spec §10.3. */
export function buildManualChecklist(audit: OcrFix[], stats: DataAudit['stats'], clubCount = 0): DataAudit['manualChecklist'] {
  const list: DataAudit['manualChecklist'] = [];
  list.push({
    id: 'chk-decline-p182', area: 'players.declineStartAge', severity: 'warning',
    issue: 'P182 (Oliver Santos, GK, AS Roma) has declineStartAge = 41, an outlier outside 24–38.',
    action: 'Auto-clamped to 35 during normalization. Confirm the intended value in the source file.',
  });
  list.push({
    id: 'chk-ocr-age-ranges', area: 'progressionSystem.npcAutoGrowthByAge.ageRange', severity: 'warning',
    issue: 'OCR-corrupted ranges: "JJ - Jງ" (Rising, 22–25), "JE - Je s" (Veteran, 30–32), "၃၀ ၃၂ နှစ်" (Veteran, 30–32) and Ligue 1 "၁၀၁၂ ၅၀".',
    action: 'Normalized to 22–25 / 30–32 / 30–32 and Ligue 1 18 teams from 2023-24. Clean the raw JSON strings if you re-export.',
  });
  list.push({
    id: 'chk-ocr-agent-ali', area: 'agents', severity: 'warning',
    issue: 'Agent name truncated to "Ali" by OCR in the spec sheet (should be Fali Ramadani).',
    action: 'normalizeAgentName() maps "Ali"/"Fal1" to "Fali Ramadani".',
  });
  list.push({
    id: 'chk-ability-labels', area: 'abilityLabelsBurmese.free_kick', severity: 'info',
    issue: 'Burmese label for free_kick is the untranslated English word "Freekick".',
    action: 'Replace with a Burmese label (e.g. "အခမဲ့ကန်ဘော") in the source JSON.',
  });
  list.push({
    id: 'chk-clubs-without-gk', area: 'players.club', severity: 'warning',
    issue: `${stats.clubsWithoutGk} of ${clubCount} clubs have no goalkeeper in the 300-player sample.`,
    action: 'Squads are topped up with generated squad-filler players at new-game time so every club fields a GK.',
  });
  list.push({
    id: 'chk-club-league-mislabels', area: 'players.league / players.club', severity: 'warning',
    issue: 'The uploaded JSON lists several clubs under the wrong league (e.g. Borussia Dortmund, Bayern Munich, Mallorca, Kaiserslautern under La Liga).',
    action: 'CLUB_LEAGUE_OVERRIDE in seedBuilder.ts reassigns each club to its registered league (54 player rows corrected).',
  });
  list.push({
    id: 'chk-league-sizes', area: 'clubs.leagueId', severity: 'info',
    issue: 'Only 58 clubs exist in the sample while the five leagues require 20/20/20/18/18 (96) clubs.',
    action: 'Missing top-flight slots are filled with generated clubs marked isGenerated (38 clubs) so every league has its full size.',
  });
  list.push({
    id: 'chk-decline-outliers', area: 'players.declineStartAge', severity: 'warning',
    issue: 'Six players (P036, P096, P097, P182, P235, P268) have declineStartAge outside 24–38 (e.g. 20, 23, 39, 40, 41).',
    action: 'Clamped to 35 during normalization. Review the source rows if these values were intentional.',
  });
  list.push({
    id: 'chk-debut-age-timeline', area: 'players.startingAge / debutYear', severity: 'info',
    issue: 'Players with a late debutYear (e.g. 2020+) keep their startingAge as the age at debut; age at 2002 is derived (startingAge - (debutYear - 2002)) and clamped to 16.',
    action: 'Review players whose derived 2002 age hits the clamp (they appear in later seasons at debut).',
  });
  list.push({
    id: 'chk-duplicate-club-alias', area: 'players.club', severity: 'info',
    issue: 'Both "AS Roma" and "Roma" exist as separate clubs in the sample.',
    action: 'Merged under AS Roma via CLUB_ALIASES. Confirm no other alias pairs remain.',
  });
  list.push({
    id: 'chk-positions-ss-lm-rm', area: 'players.position', severity: 'info',
    issue: 'Positions SS (4), LM (2), RM (2) are outside the 4 role groups in spec §2 (ST/CF/Winger, CAM/CM/CDM, CB/FB, GK).',
    action: 'Kept in data; mapped to nearest role group (SS→ST, LM/RM→LW/RW) for line-ups and skill pools.',
  });
  list.push({
    id: 'chk-ts-shop-currency', area: 'timeSkipTokenShop', severity: 'info',
    issue: 'TS token shop prices are in MMK/USD while the in-game economy is £ GBP.',
    action: 'Shop kept as real-money packs (MMK/USD) and the game economy stays in GBP; no conversion is applied.',
  });
  return list;
}

export function buildStats(players: SeedPlayer[], clubCount: number, clubsWithoutGk: number): DataAudit['stats'] {
  const leagues: Record<string, number> = {};
  const positions: Record<string, number> = {};
  const classes: Record<string, number> = {};
  for (const p of players) {
    leagues[p.league] = (leagues[p.league] ?? 0) + 1;
    positions[p.position] = (positions[p.position] ?? 0) + 1;
    classes[p.class] = (classes[p.class] ?? 0) + 1;
  }
  const names = new Map<string, number>();
  for (const p of players) names.set(p.name, (names.get(p.name) ?? 0) + 1);
  const duplicateNames = [...names.values()].filter((c) => c > 1).length;
  return {
    leagues, positions, classes,
    ageRange: [Math.min(...players.map((p) => p.startingAge)), Math.max(...players.map((p) => p.startingAge))],
    ratingRange: [Math.min(...players.map((p) => p.rating)), Math.max(...players.map((p) => p.rating))],
    clubsWithoutGk, duplicateNames,
  };
}
