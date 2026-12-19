/* ============================================================================
 * Static reference tables derived from the spec + JSON (skills, agents,
 * leagues, economy, names). All currency is GBP (£) unless noted.
 * ========================================================================== */
import type { AbilityKey, AgentDef, FormationId, LeagueDef, Position, SkillDef } from './types';

export const ALL_ABILITIES: AbilityKey[] = [
  'shooting', 'short_passing', 'long_passing', 'dribbling', 'pace', 'positioning', 'vision',
  'pass_lane_finder', 'creativity', 'stamina', 'strength', 'heading', 'long_shots', 'free_kick',
  'interceptions', 'tackling', 'defending', 'gk_diving', 'gk_reflexes', 'gk_handling',
  'gk_arm_movement', 'penalties',
];

export const ABILITY_LABELS_EN: Record<AbilityKey, string> = {
  shooting: 'Finishing', short_passing: 'Short Passing', long_passing: 'Long Passing', dribbling: 'Dribbling',
  pace: 'Pace', positioning: 'Positioning', vision: 'Vision', pass_lane_finder: 'Pass Lane Finder',
  creativity: 'Creativity', stamina: 'Stamina', strength: 'Strength', heading: 'Heading',
  long_shots: 'Long Shots', free_kick: 'Free Kick', interceptions: 'Interceptions', tackling: 'Tackling',
  defending: 'Defending', gk_diving: 'GK Diving', gk_reflexes: 'GK Reflexes', gk_handling: 'GK Handling',
  gk_arm_movement: 'GK Arm Movement', penalties: 'Penalties',
};

/** Spec §4: Core abilities (including Penalties) mapped to positions. */
export const CORE_ABILITIES: { ability: AbilityKey; label: string; positions: Position[] }[] = [
  { ability: 'shooting', label: 'Finishing / Shooting', positions: ['ST', 'CF', 'LW', 'RW'] },
  { ability: 'short_passing', label: 'Passing', positions: ['CM', 'CAM', 'ST'] },
  { ability: 'pace', label: 'Pace / Speed', positions: ['LW', 'RW', 'ST', 'LB', 'RB'] },
  { ability: 'positioning', label: 'Positioning', positions: ['ST', 'CAM', 'CB'] },
  { ability: 'heading', label: 'Heading', positions: ['ST', 'CB'] },
  { ability: 'long_shots', label: 'Long Shots', positions: ['CAM', 'CM', 'ST'] },
  { ability: 'penalties', label: 'Penalties', positions: ['ST', 'CAM', 'CM'] },
  { ability: 'dribbling', label: 'Dribbling / Control', positions: ['LW', 'RW', 'CAM', 'ST'] },
  { ability: 'stamina', label: 'Stamina / Physical', positions: ['ST', 'CF', 'LW', 'RW', 'LM', 'RM', 'CAM', 'CM', 'CDM', 'CB', 'LB', 'RB', 'GK', 'SS'] },
  { ability: 'tackling', label: 'Defending / Tackling', positions: ['CB', 'LB', 'RB', 'CDM'] },
];

export const POSITION_GROUPS: { id: string; label: string; positions: Position[] }[] = [
  { id: 'attack', label: 'ST / CF / Winger', positions: ['ST', 'CF', 'LW', 'RW'] },
  { id: 'midfield', label: 'CAM / CM / CDM', positions: ['CAM', 'CM', 'CDM'] },
  { id: 'defense', label: 'CB / FB', positions: ['CB', 'LB', 'RB'] },
  { id: 'gk', label: 'GK', positions: ['GK'] },
];

export const FORMATIONS: Record<FormationId, { label: string; slots: { role: Position; x: number; y: number }[] }> = {
  '4-4-2': {
    label: '4-4-2', slots: [
      { role: 'GK', x: 50, y: 92 }, { role: 'LB', x: 12, y: 74 }, { role: 'CB', x: 37, y: 76 }, { role: 'CB', x: 63, y: 76 }, { role: 'RB', x: 88, y: 74 },
      { role: 'LM', x: 12, y: 50 }, { role: 'CM', x: 37, y: 52 }, { role: 'CM', x: 63, y: 52 }, { role: 'RM', x: 88, y: 50 },
      { role: 'ST', x: 38, y: 24 }, { role: 'ST', x: 62, y: 24 },
    ],
  },
  '4-3-3': {
    label: '4-3-3', slots: [
      { role: 'GK', x: 50, y: 92 }, { role: 'LB', x: 12, y: 74 }, { role: 'CB', x: 37, y: 76 }, { role: 'CB', x: 63, y: 76 }, { role: 'RB', x: 88, y: 74 },
      { role: 'CM', x: 28, y: 54 }, { role: 'CDM', x: 50, y: 58 }, { role: 'CM', x: 72, y: 54 },
      { role: 'LW', x: 16, y: 26 }, { role: 'ST', x: 50, y: 20 }, { role: 'RW', x: 84, y: 26 },
    ],
  },
  '4-2-3-1': {
    label: '4-2-3-1', slots: [
      { role: 'GK', x: 50, y: 92 }, { role: 'LB', x: 12, y: 74 }, { role: 'CB', x: 37, y: 76 }, { role: 'CB', x: 63, y: 76 }, { role: 'RB', x: 88, y: 74 },
      { role: 'CDM', x: 36, y: 58 }, { role: 'CDM', x: 64, y: 58 },
      { role: 'LW', x: 14, y: 38 }, { role: 'CAM', x: 50, y: 38 }, { role: 'RW', x: 86, y: 38 }, { role: 'ST', x: 50, y: 18 },
    ],
  },
  '3-5-2': {
    label: '3-5-2', slots: [
      { role: 'GK', x: 50, y: 92 }, { role: 'CB', x: 25, y: 76 }, { role: 'CB', x: 50, y: 78 }, { role: 'CB', x: 75, y: 76 },
      { role: 'LM', x: 10, y: 54 }, { role: 'CM', x: 32, y: 56 }, { role: 'CDM', x: 50, y: 60 }, { role: 'CM', x: 68, y: 56 }, { role: 'RM', x: 90, y: 54 },
      { role: 'ST', x: 38, y: 24 }, { role: 'ST', x: 62, y: 24 },
    ],
  },
  '5-3-2': {
    label: '5-3-2', slots: [
      { role: 'GK', x: 50, y: 92 }, { role: 'LB', x: 8, y: 68 }, { role: 'CB', x: 28, y: 78 }, { role: 'CB', x: 50, y: 80 }, { role: 'CB', x: 72, y: 78 }, { role: 'RB', x: 92, y: 68 },
      { role: 'CM', x: 28, y: 54 }, { role: 'CM', x: 50, y: 56 }, { role: 'CM', x: 72, y: 54 },
      { role: 'ST', x: 38, y: 26 }, { role: 'ST', x: 62, y: 26 },
    ],
  },
  '4-1-4-1': {
    label: '4-1-4-1', slots: [
      { role: 'GK', x: 50, y: 92 }, { role: 'LB', x: 12, y: 74 }, { role: 'CB', x: 37, y: 76 }, { role: 'CB', x: 63, y: 76 }, { role: 'RB', x: 88, y: 74 },
      { role: 'CDM', x: 50, y: 62 }, { role: 'LM', x: 14, y: 46 }, { role: 'CM', x: 36, y: 48 }, { role: 'CM', x: 64, y: 48 }, { role: 'RM', x: 86, y: 46 },
      { role: 'ST', x: 50, y: 20 },
    ],
  },
};

/* ------------------------------- Leagues --------------------------------- */
/* v5: top 10 European leagues in two tiers (2002-2026).
 *  Tier 1 = the "Big Five" top flights; tier 2 = Eredivisie, Primeira Liga,
 *  EFL Championship, Belgian Pro League, Süper Lig. Each tier-2 division is
 *  paired with a tier-1 league (partnerId) for promotion / relegation. */
export const LEAGUE_DEFS: LeagueDef[] = [
  { id: 'PL', name: 'Premier League', country: 'England', countryCode: 'ENG', teams: 20, relegation: 3, relegationNote: 'Bottom 3 relegated', promotionSlots: 3, formatFromYear: 2002, tvPoolM: 175, color: '#3d195b', tier: 1, relegationLeagueId: 'CHA' },
  { id: 'LL', name: 'La Liga', country: 'Spain', countryCode: 'ESP', teams: 20, relegation: 3, relegationNote: 'Bottom 3 relegated', promotionSlots: 3, formatFromYear: 2002, tvPoolM: 120, color: '#ee8707', tier: 1, relegationLeagueId: 'PRI' },
  { id: 'SA', name: 'Serie A', country: 'Italy', countryCode: 'ITA', teams: 20, relegation: 3, relegationNote: 'Bottom 3 relegated (20 teams from 2004-05)', promotionSlots: 3, formatFromYear: 2004, tvPoolM: 110, color: '#0067b1', tier: 1 },
  { id: 'BL', name: 'Bundesliga', country: 'Germany', countryCode: 'GER', teams: 18, relegation: 2, relegationNote: 'Bottom 2 relegated + 1 relegation play-off', promotionSlots: 2, formatFromYear: 2002, tvPoolM: 100, color: '#d20515', tier: 1, relegationLeagueId: 'ERE' },
  { id: 'L1', name: 'Ligue 1', country: 'France', countryCode: 'FRA', teams: 18, relegation: 2, relegationNote: '18 teams from 2023-24; bottom 2 down + play-off', promotionSlots: 2, formatFromYear: 2023, tvPoolM: 85, color: '#091c3e', tier: 1, relegationLeagueId: 'BEL' },
  { id: 'ERE', name: 'Eredivisie', country: 'Netherlands', countryCode: 'NED', teams: 18, relegation: 2, relegationNote: 'Bottom 2 relegated', promotionSlots: 2, formatFromYear: 2002, tvPoolM: 38, color: '#e30613', tier: 2, partnerId: 'BL' },
  { id: 'PRI', name: 'Primeira Liga', country: 'Portugal', countryCode: 'POR', teams: 18, relegation: 2, relegationNote: 'Bottom 2 relegated', promotionSlots: 2, formatFromYear: 2002, tvPoolM: 36, color: '#046a38', tier: 2, partnerId: 'LL' },
  { id: 'CHA', name: 'EFL Championship', country: 'England', countryCode: 'ENG', teams: 24, relegation: 3, relegationNote: 'Top 3 promoted to the Premier League; bottom 3 relegated', promotionSlots: 3, formatFromYear: 2002, tvPoolM: 32, color: '#1b458f', tier: 2, partnerId: 'PL' },
  { id: 'BEL', name: 'Belgian Pro League', country: 'Belgium', countryCode: 'BEL', teams: 16, relegation: 2, relegationNote: 'Bottom 2 relegated', promotionSlots: 2, formatFromYear: 2002, tvPoolM: 26, color: '#fdb913', tier: 2, partnerId: 'L1' },
  { id: 'SUL', name: 'Süper Lig', country: 'Turkey', countryCode: 'TUR', teams: 18, relegation: 2, relegationNote: 'Bottom 2 relegated', promotionSlots: 2, formatFromYear: 2002, tvPoolM: 24, color: '#ce1126', tier: 2 },
];

/** Season-start years for every historical format a league used inside 2002-2026.
 *  Each entry: [seasonStartYear, teamCount]. The engine picks the newest entry that
 *  is <= the season being generated, so a league can change size more than once
 *  (e.g. Serie A: 18 -> 20 in 2004; Ligue 1: 20 -> 18 in 2023). */
export const LEAGUE_FORMAT_HISTORY: Record<string, [number, number][]> = {
  PL: [[2002, 20]],
  LL: [[2002, 20]],
  SA: [[2002, 18], [2004, 20]],
  BL: [[2002, 18]],
  L1: [[2002, 20], [2023, 18]],
  ERE: [[2002, 18]],
  PRI: [[2002, 18]],
  CHA: [[2002, 24]],
  BEL: [[2002, 16]],
  SUL: [[2002, 18]],
};

/** Historical format overrides: Serie A had 18 teams until 2003-04, Ligue 1 had 20 until 2022-23. */
export function leagueFormatForYear(league: LeagueDef, seasonStartYear: number): { teams: number; relegation: number; note: string } {
  if (league.id === 'SA' && seasonStartYear < 2004) return { teams: 18, relegation: 3, note: '18 teams (expanded to 20 in 2004-05)' };
  if (league.id === 'L1' && seasonStartYear < 2023) return { teams: 20, relegation: 3, note: '20 teams until 2022-23 (18 from 2023-24)' };
  if (league.id === 'PL' && seasonStartYear < 2007) return { teams: 20, relegation: 3, note: '20 teams, bottom 3 relegated' };
  return { teams: league.teams, relegation: league.relegation, note: league.relegationNote };
}

/** Number of teams a league fielded in the given season (start year). */
export function leagueTeamCountFor(league: LeagueDef, seasonStartYear: number): number {
  const hist = LEAGUE_FORMAT_HISTORY[league.id];
  if (!hist) return league.teams;
  let teams = hist[0][1];
  for (const [year, n] of hist) if (seasonStartYear >= year) teams = n;
  return teams;
}

export function leagueById(leagueId: string): LeagueDef | undefined {
  return LEAGUE_DEFS.find((l) => l.id === leagueId);
}

/** Tier-2 league feeding a tier-1 division (promotion/relegation partner), if any. */
export function feederLeagueOf(leagueId: string): LeagueDef | undefined {
  const l = leagueById(leagueId);
  return l?.relegationLeagueId ? leagueById(l.relegationLeagueId) : undefined;
}

/* ------------------------------ Coaches (v5) ----------------------------- */
export interface CoachDef {
  id: string;
  name: string;
  /** 0..100 staff quality: drives the team-strength bonus and player development */
  rating: number;
  /** annual salary in £m */
  salaryM: number;
  style: string;
  preferredFormation?: FormationId;
}

/** Head coach market. A coach can be hired for the managed club (Finance → Staff). */
export const COACH_DEFS: CoachDef[] = [
  { id: 'CO01', name: 'Sir Alex Ferguson', rating: 97, salaryM: 9.5, style: 'Man-management master', preferredFormation: '4-4-2' },
  { id: 'CO02', name: 'Arsène Wenger', rating: 94, salaryM: 8.5, style: 'Attacking, technical football', preferredFormation: '4-4-2' },
  { id: 'CO03', name: 'Carlo Ancelotti', rating: 95, salaryM: 9.0, style: 'Calm big-game operator', preferredFormation: '4-3-3' },
  { id: 'CO04', name: 'Pep Guardiola', rating: 96, salaryM: 10.0, style: 'Positional play', preferredFormation: '4-3-3' },
  { id: 'CO05', name: 'José Mourinho', rating: 93, salaryM: 8.5, style: 'Counter-attacking pragmatist', preferredFormation: '4-2-3-1' },
  { id: 'CO06', name: 'Jürgen Klopp', rating: 93, salaryM: 8.0, style: 'Gegenpressing', preferredFormation: '4-3-3' },
  { id: 'CO07', name: 'Marcello Lippi', rating: 90, salaryM: 6.5, style: 'Tactical flexibility', preferredFormation: '4-2-3-1' },
  { id: 'CO08', name: 'Fabio Capello', rating: 89, salaryM: 6.0, style: 'Discipline and structure', preferredFormation: '4-4-2' },
  { id: 'CO09', name: 'Diego Simeone', rating: 88, salaryM: 6.5, style: 'Defensive intensity', preferredFormation: '4-4-2' },
  { id: 'CO10', name: 'Louis van Gaal', rating: 88, salaryM: 5.5, style: 'Total football school', preferredFormation: '4-3-3' },
  { id: 'CO11', name: 'Ottmar Hitzfeld', rating: 87, salaryM: 5.5, style: 'Balanced, winning mentality', preferredFormation: '4-4-2' },
  { id: 'CO12', name: 'Giovanni Trapattoni', rating: 85, salaryM: 4.5, style: 'Catenaccio organiser', preferredFormation: '4-4-2' },
  { id: 'CO13', name: 'Unai Emery', rating: 84, salaryM: 4.5, style: 'Detail-obsessed preparer', preferredFormation: '4-2-3-1' },
  { id: 'CO14', name: 'Mauricio Pochettino', rating: 83, salaryM: 4.0, style: 'High-energy pressing', preferredFormation: '4-2-3-1' },
  { id: 'CO15', name: 'Luciano Spalletti', rating: 83, salaryM: 4.0, style: 'Fluid attacking shape', preferredFormation: '4-3-3' },
  { id: 'CO16', name: 'Brendan Rodgers', rating: 80, salaryM: 3.2, style: 'Possession-based', preferredFormation: '4-3-3' },
  { id: 'CO17', name: 'Rafa Benítez', rating: 80, salaryM: 3.0, style: 'Compact, structured', preferredFormation: '4-2-3-1' },
  { id: 'CO18', name: 'Graham Potter', rating: 77, salaryM: 2.4, style: 'Modern, flexible', preferredFormation: '3-5-2' },
  { id: 'CO19', name: 'Thomas Frank', rating: 76, salaryM: 2.2, style: 'Set-piece specialist', preferredFormation: '4-3-3' },
  { id: 'CO20', name: 'Marco Silva', rating: 75, salaryM: 2.0, style: 'Organised, counter-pressing', preferredFormation: '4-2-3-1' },
  { id: 'CO21', name: 'Nuno Espírito Santo', rating: 74, salaryM: 1.8, style: 'Defensive solidity', preferredFormation: '5-3-2' },
  { id: 'CO22', name: 'Ruud van Nistelrooy', rating: 70, salaryM: 1.4, style: 'Rising young coach', preferredFormation: '4-3-3' },
];

/* ---------------------- Sponsorship & TV deal templates ------------------- */
/** Base sponsor / broadcast deal values (multiplied by club reputation & league pool). */
export const SPONSOR_TEMPLATES: { tier: string; mult: number; label: string }[] = [
  { tier: 'Local', mult: 0.55, label: 'regional sponsor' },
  { tier: 'National', mult: 0.85, label: 'national brand' },
  { tier: 'Global', mult: 1.25, label: 'global partner' },
];
export const TV_TEMPLATES: { tier: string; mult: number; label: string }[] = [
  { tier: 'Standard', mult: 0.75, label: 'standard rights package' },
  { tier: 'Enhanced', mult: 1.0, label: 'enhanced rights package' },
  { tier: 'Premium', mult: 1.35, label: 'premium live rights package' },
];

/* ------------------------------- Skills (30) ------------------------------ */
export const SKILL_DEFS: SkillDef[] = [
  // Dribbling & Control (10)
  { id: 'la_croqueta', name: 'La Croqueta', category: 'Dribbling & Control', description: 'Quick inside-foot shift to escape pressure in tight areas.', primaryAbility: 'dribbling', secondaryAbility: 'creativity', positions: ['LW', 'RW', 'CAM', 'CM', 'ST', 'CF'], maxLevel: 10 },
  { id: 'cruyff_turn', name: 'Cruyff Turn', category: 'Dribbling & Control', description: 'Drag the ball behind the standing leg to change direction.', primaryAbility: 'dribbling', secondaryAbility: 'pace', positions: ['LW', 'RW', 'CAM', 'ST', 'CF', 'LB', 'RB'], maxLevel: 10 },
  { id: 'marseille_turn', name: 'Marseille Turn', category: 'Dribbling & Control', description: '360° roulette using sole and inside of the foot.', primaryAbility: 'dribbling', secondaryAbility: 'strength', positions: ['LW', 'RW', 'CAM', 'CM', 'ST', 'CF'], maxLevel: 10 },
  { id: 'elastico', name: 'Elastico', category: 'Dribbling & Control', description: 'Snap the ball outside then inside to unbalance the defender.', primaryAbility: 'dribbling', secondaryAbility: 'creativity', positions: ['LW', 'RW', 'CAM', 'ST'], maxLevel: 10 },
  { id: 'step_over', name: 'Step Over', category: 'Dribbling & Control', description: 'Feint over the ball to freeze the full-back.', primaryAbility: 'dribbling', secondaryAbility: 'pace', positions: ['LW', 'RW', 'ST', 'CF', 'LB', 'RB'], maxLevel: 10 },
  { id: 'rainbow_flick', name: 'Rainbow Flick', category: 'Dribbling & Control', description: 'Lift the ball over the defender with a heel-to-toe arc.', primaryAbility: 'dribbling', secondaryAbility: 'creativity', positions: ['LW', 'RW', 'ST', 'CAM'], maxLevel: 10 },
  { id: 'sombrero_flick', name: 'Sombrero Flick', category: 'Dribbling & Control', description: 'Chip the ball over a sliding opponent and collect it.', primaryAbility: 'dribbling', secondaryAbility: 'vision', positions: ['LW', 'RW', 'CAM', 'CM', 'ST'], maxLevel: 10 },
  { id: 'nutmeg', name: 'Nutmeg', category: 'Dribbling & Control', description: 'Pass the ball through the defender’s legs.', primaryAbility: 'dribbling', secondaryAbility: 'creativity', positions: ['LW', 'RW', 'CAM', 'CM', 'ST', 'CF'], maxLevel: 10 },
  { id: 'berba_spin', name: 'Berba Spin', category: 'Dribbling & Control', description: 'First-touch spin away from the defender.', primaryAbility: 'dribbling', secondaryAbility: 'positioning', positions: ['ST', 'CF', 'CAM', 'LW', 'RW'], maxLevel: 10 },
  { id: 'body_feint', name: 'Body Feint', category: 'Dribbling & Control', description: 'Drop the shoulder to send the marker the wrong way.', primaryAbility: 'dribbling', secondaryAbility: 'pace', positions: ['LW', 'RW', 'ST', 'CF', 'CAM', 'CM'], maxLevel: 10 },
  // Shooting & Finishing (7)
  { id: 'knuckleball_shot', name: 'Knuckleball Shot', category: 'Shooting & Finishing', description: 'Unpredictable dipping strike from distance.', primaryAbility: 'long_shots', secondaryAbility: 'shooting', positions: ['ST', 'CF', 'CAM', 'CM'], maxLevel: 10 },
  { id: 'finesse_curler', name: 'Finesse Curler', category: 'Shooting & Finishing', description: 'Precise curled finish into the far corner.', primaryAbility: 'shooting', secondaryAbility: 'creativity', positions: ['LW', 'RW', 'ST', 'CF', 'CAM'], maxLevel: 10 },
  { id: 'trivela', name: 'Trivela', category: 'Shooting & Finishing', description: 'Outside-of-the-boot swerve around the goalkeeper.', primaryAbility: 'shooting', secondaryAbility: 'long_shots', positions: ['LW', 'RW', 'CAM', 'CM', 'ST'], maxLevel: 10 },
  { id: 'chip_shot', name: 'Chip Shot', category: 'Shooting & Finishing', description: 'Delicate lob over an advancing keeper.', primaryAbility: 'shooting', secondaryAbility: 'positioning', positions: ['ST', 'CF', 'LW', 'RW', 'CAM'], maxLevel: 10 },
  { id: 'bicycle_kick', name: 'Bicycle Kick', category: 'Shooting & Finishing', description: 'Acrobatic overhead volley from a crossed ball.', primaryAbility: 'shooting', secondaryAbility: 'strength', positions: ['ST', 'CF', 'LW', 'RW'], maxLevel: 10 },
  { id: 'power_header', name: 'Power Header', category: 'Shooting & Finishing', description: 'Rising, thunderous header from set pieces.', primaryAbility: 'heading', secondaryAbility: 'strength', positions: ['ST', 'CF', 'CB'], maxLevel: 10 },
  { id: 'first_time_volley', name: 'First-Time Volley', category: 'Shooting & Finishing', description: 'Strike a dropping ball cleanly without a touch.', primaryAbility: 'shooting', secondaryAbility: 'positioning', positions: ['ST', 'CF', 'CAM', 'CM', 'LW', 'RW'], maxLevel: 10 },
  // Passing & Creation (7)
  { id: 'through_ball_master', name: 'Through Ball Master', category: 'Passing & Creation', description: 'Weighted killer pass between defenders.', primaryAbility: 'short_passing', secondaryAbility: 'pass_lane_finder', positions: ['CAM', 'CM', 'ST', 'CF'], maxLevel: 10 },
  { id: 'pinged_driven_pass', name: 'Pinged Driven Pass', category: 'Passing & Creation', description: 'Flat, fast switch to a teammate 40 yards away.', primaryAbility: 'long_passing', secondaryAbility: 'vision', positions: ['CM', 'CDM', 'CB', 'LB', 'RB', 'CAM'], maxLevel: 10 },
  { id: 'no_look_pass', name: 'No-Look Pass', category: 'Passing & Creation', description: 'Disguise a pass by looking elsewhere.', primaryAbility: 'short_passing', secondaryAbility: 'creativity', positions: ['CAM', 'CM', 'ST', 'LW', 'RW'], maxLevel: 10 },
  { id: 'rabona_cross', name: 'Rabona Cross', category: 'Passing & Creation', description: 'Cross with the legs wrapped behind the standing leg.', primaryAbility: 'long_passing', secondaryAbility: 'creativity', positions: ['LW', 'RW', 'LB', 'RB', 'LM', 'RM'], maxLevel: 10 },
  { id: 'early_whipped_cross', name: 'Early Whipped Cross', category: 'Passing & Creation', description: 'First-time curved cross before the defence is set.', primaryAbility: 'long_passing', secondaryAbility: 'vision', positions: ['LW', 'RW', 'LM', 'RM', 'LB', 'RB'], maxLevel: 10 },
  { id: 'backheel_pass', name: 'Backheel Pass', category: 'Passing & Creation', description: 'Flick with the heel into the path of a runner.', primaryAbility: 'short_passing', secondaryAbility: 'creativity', positions: ['CAM', 'CM', 'ST', 'CF', 'LW', 'RW'], maxLevel: 10 },
  { id: 'long_diagonal_switch', name: 'Long Diagonal Switch', category: 'Passing & Creation', description: 'Precise diagonal to change the point of attack.', primaryAbility: 'long_passing', secondaryAbility: 'vision', positions: ['CB', 'CDM', 'CM', 'LB', 'RB', 'GK'], maxLevel: 10 },
  // Physical, Defense & Leadership (6)
  { id: 'explosive_acceleration', name: 'Explosive Acceleration', category: 'Physical, Defense & Leadership', description: 'Burst into space over the first five yards.', primaryAbility: 'pace', secondaryAbility: 'stamina', positions: ['LW', 'RW', 'ST', 'CF', 'LB', 'RB', 'CB'], maxLevel: 10 },
  { id: 'slide_tackle_precision', name: 'Slide Tackle Precision', category: 'Physical, Defense & Leadership', description: 'Time a sliding challenge to win the ball cleanly.', primaryAbility: 'tackling', secondaryAbility: 'defending', positions: ['CB', 'LB', 'RB', 'CDM'], maxLevel: 10 },
  { id: 'interception_anticipation', name: 'Interception Anticipation', category: 'Physical, Defense & Leadership', description: 'Read the pass and step in front of the receiver.', primaryAbility: 'interceptions', secondaryAbility: 'positioning', positions: ['CB', 'CDM', 'CM', 'LB', 'RB'], maxLevel: 10 },
  { id: 'penalty_specialist', name: 'Penalty Specialist', category: 'Physical, Defense & Leadership', description: 'Composed, repeatable penalty technique under pressure.', primaryAbility: 'penalties', secondaryAbility: 'shooting', positions: ['ST', 'CF', 'CAM', 'CM', 'LW', 'RW'], maxLevel: 10 },
  { id: 'captain_leadership', name: 'Captain Leadership', category: 'Physical, Defense & Leadership', description: 'Lift team morale and organise the side in big moments.', primaryAbility: 'creativity', secondaryAbility: 'vision', positions: ['CB', 'CM', 'CDM', 'ST', 'CF', 'GK', 'LB', 'RB', 'CAM'], maxLevel: 10 },
  { id: 'acrobatic_clearance', name: 'Acrobatic Clearance', category: 'Physical, Defense & Leadership', description: 'Hook or overhead-kick the ball clear from danger.', primaryAbility: 'defending', secondaryAbility: 'strength', positions: ['CB', 'LB', 'RB', 'CDM'], maxLevel: 10 },
];

export const SKILL_CATEGORIES = [
  'Dribbling & Control', 'Shooting & Finishing', 'Passing & Creation', 'Physical, Defense & Leadership',
] as const;

/* ------------------------------- Agents (20) ------------------------------ */
export const AGENT_DEFS: AgentDef[] = [
  { id: 'AG01', name: 'Jorge Mendes', power: 96, feePct: 10, region: 'Portugal / Global', tier: 'Elite', style: 'Super-agent, big-club network' },
  { id: 'AG02', name: 'Fali Ramadani', power: 84, feePct: 8, region: 'Italy / Balkans', tier: 'Major', style: 'Serie A specialist' },
  { id: 'AG03', name: 'Rafaela Pimenta', power: 88, feePct: 9, region: 'Brazil / Europe', tier: 'Elite', style: 'Contract architect' },
  { id: 'AG04', name: 'Kia Joorabchian', power: 82, feePct: 9, region: 'England / Iran', tier: 'Major', style: 'Premier League deal-maker' },
  { id: 'AG05', name: 'Jonathan Barnett', power: 86, feePct: 8, region: 'England', tier: 'Elite', style: 'Record-breaking transfers' },
  { id: 'AG06', name: 'Alessandro Lucci', power: 78, feePct: 7, region: 'Italy', tier: 'Major', style: 'Italian market insider' },
  { id: 'AG07', name: 'Pini Zahavi', power: 85, feePct: 9, region: 'Israel / Europe', tier: 'Elite', style: 'Veteran fixer' },
  { id: 'AG08', name: 'Volker Struth', power: 80, feePct: 7, region: 'Germany', tier: 'Major', style: 'Bundesliga power broker' },
  { id: 'AG09', name: 'David Manasseh', power: 79, feePct: 7, region: 'England', tier: 'Major', style: 'Stellar group co-founder' },
  { id: 'AG10', name: 'Joshua Barnett', power: 74, feePct: 6, region: 'England', tier: 'Rising', style: 'Next-gen deal-maker' },
  { id: 'AG11', name: 'Giuliano Bertolucci', power: 77, feePct: 7, region: 'Italy / Brazil', tier: 'Major', style: 'South American pipeline' },
  { id: 'AG12', name: 'Arturo Canales', power: 76, feePct: 7, region: 'Spain', tier: 'Major', style: 'La Liga negotiator' },
  { id: 'AG13', name: 'Iván de la Peña', power: 70, feePct: 6, region: 'Spain', tier: 'Rising', style: 'Former player turned agent' },
  { id: 'AG14', name: 'Federico Pastorello', power: 75, feePct: 7, region: 'Italy', tier: 'Major', style: 'Loan-market specialist' },
  { id: 'AG15', name: 'Giuseppe Riso', power: 74, feePct: 6, region: 'Italy', tier: 'Major', style: 'Serie A youth specialist' },
  { id: 'AG16', name: 'Moussa Sissoko', power: 72, feePct: 6, region: 'France / Mali', tier: 'Rising', style: 'Ligue 1 operator' },
  { id: 'AG17', name: 'Dursun', power: 73, feePct: 6, region: 'Turkey / Germany', tier: 'Rising', style: 'Diaspora network' },
  { id: 'AG18', name: 'Kees Vos', power: 78, feePct: 7, region: 'Netherlands', tier: 'Major', style: 'Eredivisie to top-5 bridge' },
  { id: 'AG19', name: 'Enzo Raiola', power: 80, feePct: 8, region: 'Italy / Netherlands', tier: 'Major', style: 'Inherited heavyweight client list' },
  { id: 'AG20', name: 'Meïssa N’Diaye', power: 71, feePct: 6, region: 'France / Senegal', tier: 'Rising', style: 'West African talent scout' },
];

export const FORMATION_IDS: FormationId[] = ['4-4-2', '4-3-3', '4-2-3-1', '3-5-2', '5-3-2', '4-1-4-1'];

/* ------------------------------- Economy --------------------------------- */
/* All in £ millions unless noted. */
export const ECONOMY = {
  currency: 'GBP',
  symbol: '£',
  tvLiveRangeM: [15, 175] as [number, number],
  homeTicketBase: 28, // £ per seat
  awaySharePct: 0.08,
  jerseyRevenuePerFan: 1.85, // £ per fan base million
  prizeMoneyPerPositionM: 2.4,
  winBonusK: 85,
  drawBonusK: 30,
  baseWageRatio: 0.62,
  transferWindow: { summerStartMonth: 6, summerEndMonth: 8, winterStartMonth: 0, winterEndMonth: 0 },
  ucl: { leaguePhaseTeams: 36, winnerPrizeM: 18, perWinM: 2.1, perDrawM: 0.7 },
  uel: { winnerPrizeM: 8, perWinM: 0.6 },
  uecl: { winnerPrizeM: 5, perWinM: 0.35 },
  superCupWinnerM: 4,
  domesticCupWinnerM: 3.5,
  domesticCupRunnerM: 1.8,
  /* v5: sponsorship / live TV / market income shares of the league TV pool */
  sponsorShareOfPool: 0.42,
  tvLiveShareOfPool: 0.55,
  marketShareOfPool: 0.12,
  /* v5: stadium upgrade (level 1..5) cost and capacity/ticket effect */
  stadiumUpgradeCostM: [4, 9, 16, 26, 40] as number[],
  stadiumCapacityPerLevel: 0.14,
  stadiumTicketPerLevel: 0.12,
  stadiumMaxLevel: 5,
  /* v5: coach rating -> team strength bonus: 1 + (rating - 60)/100 * coachBonusScale */
  coachBonusScale: 0.12,
};

export const NATIONALITIES = [
  'England', 'Spain', 'Italy', 'Germany', 'France', 'Portugal', 'Brazil', 'Argentina', 'Netherlands', 'Belgium',
  'Croatia', 'Uruguay', 'Colombia', 'Japan', 'South Korea', 'Nigeria', 'Senegal', 'Ghana', 'Egypt', 'Morocco',
  'Norway', 'Sweden', 'Denmark', 'Poland', 'Serbia', 'Turkey', 'United States', 'Mexico', 'Myanmar', 'Thailand',
];

export const SEASON_MONTH_LABELS = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
