/* ============================================================================
 * Domain types - European Football Simulator 2002-2026 (v3 merged spec)
 * ========================================================================== */

export type Position = 'ST' | 'CF' | 'LW' | 'RW' | 'LM' | 'RM' | 'CAM' | 'CM' | 'CDM' | 'CB' | 'LB' | 'RB' | 'GK' | 'SS';

export type AbilityKey =
  | 'shooting' | 'short_passing' | 'long_passing' | 'dribbling' | 'pace' | 'positioning' | 'vision'
  | 'pass_lane_finder' | 'creativity' | 'stamina' | 'strength' | 'heading' | 'long_shots' | 'free_kick'
  | 'interceptions' | 'tackling' | 'defending' | 'gk_diving' | 'gk_reflexes' | 'gk_handling'
  | 'gk_arm_movement' | 'penalties';

export type Abilities = Record<AbilityKey, number>;

export interface ClassTier {
  name: string;
  minRating: number;
  maxRating: number;
  color: string;
  note?: string;
}

/** Raw JSON shape (may contain OCR artifacts in free-text fields). */
export interface RawPlayer {
  id: string;
  name: string;
  position: string;
  club: string;
  league: string;
  debutYear: number;
  startingAge: number;
  rating: number;
  class: string;
  potential: number;
  primeStartYear: number;
  primeEndYear: number;
  peakClass: string;
  declineStartAge: number;
  xp: number;
  xpToNextLevel: number;
  availableAbilityPoints: number;
  abilities: Record<string, number>;
}

export interface SeedMeta {
  title: string;
  startYear: number;
  endYear: number;
  totalPlayers: number;
  leagues: string[];
  version: string;
  updatedFeatures: string[];
  /** v5 dataset: top-flight vs second-tier league names. */
  leagueTiers?: { tier1: string[]; tier2: string[] };
}

export interface GrowthBracket {
  ageRange: string;
  phase: 'Youth' | 'Rising' | 'Peak Prime' | 'Veteran' | 'Declining';
  deltaPerSeason: string;
  focus: string;
  /** Normalized numeric bounds [min, max] parsed from deltaPerSeason. */
  minDelta: number;
  maxDelta: number;
  /** Normalized age bounds [minAge, maxAge], maxAge = 99 for open-ended. */
  minAge: number;
  maxAge: number;
}

export interface ProgressionSystem {
  freeAbilityPointsPerSeason: number;
  matchXp: {
    baseWinXp: number;
    baseDrawXp: number;
    baseLossXp: number;
    goalBonusXp: number;
    assistBonusXp: number;
    cleanSheetBonusXp: number;
    xpBarPerPoint: number;
    abilityPointsPerBar: number;
  };
  training: {
    durationHours: number;
    pointsEarnedPerSession: number;
    canSkipWithTimeSkipToken: boolean;
    tsTokenCostPerSkip: number;
  };
  agingAndDecline: { primeBoost: string; postPrime: string };
  npcAutoGrowthByAge: GrowthBracket[];
}

export interface TsTokenPackage {
  packageId: string;
  name: string;
  tsTokens: number;
  priceMMK: number;
  priceUSD: number;
  bonus: number;
}

export interface RawSeed {
  meta: SeedMeta;
  classTiers: ClassTier[];
  progressionSystem: ProgressionSystem;
  timeSkipTokenShop: TsTokenPackage[];
  abilityLabelsBurmese: Record<string, string>;
  players: RawPlayer[];
}

/* ----------------------------- Normalized seed --------------------------- */

export interface LeagueDef {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  teams: number;
  relegation: number;
  relegationNote: string;
  promotionSlots: number;
  /** Season in which the league reached its current format (for historical sim). */
  formatFromYear: number;
  /** TV money pool in GBP millions (2026 baseline). */
  tvPoolM: number;
  color: string;
  /** 1 = top flight, 2 = second tier (relegation/promotion partners). */
  tier: 1 | 2;
  /** Tier-1 league this tier-2 division feeds (promotion) / is fed by (relegation). */
  partnerId?: string;
  /** Tier-2 league that receives clubs relegated from this division (tier 1 only). */
  relegationLeagueId?: string;
}

export interface ClubDef {
  id: string;
  name: string;
  leagueId: string;
  /** 0..100 overall club strength derived from player ratings. */
  strength: number;
  reputation: number;
  budgetM: number;
  stadiumCapacity: number;
  ticketPrice: number;
  colors: [string, string];
  isTopClub: boolean;
  squadIds: string[];
  isGenerated?: boolean;
}

export interface SeedPlayer extends RawPlayer {
  abilities: Abilities;
  /** Stable club id. */
  clubId: string;
  leagueId: string;
  /** Age at the season start (debutYear) - the canonical 2002 age. */
  baseAge: number;
  preferredFoot: 'Left' | 'Right' | 'Both';
  nationality: string;
  jersey: number;
  /** normalized skill ids available to this player */
  skillPool: string[];
  generated?: boolean;
  /** generated squad filler for a thin curated club: exists for fixtures only, hidden from the user's squad/transfer lists */
  awaySquad?: boolean;
}

export interface SkillDef {
  id: string;
  name: string;
  category: 'Dribbling & Control' | 'Shooting & Finishing' | 'Passing & Creation' | 'Physical, Defense & Leadership';
  description: string;
  primaryAbility: AbilityKey;
  secondaryAbility?: AbilityKey;
  positions: Position[];
  maxLevel: number;
}

export interface AgentDef {
  id: string;
  name: string;
  /** 0..100 negotiation power */
  power: number;
  feePct: number;
  region: string;
  tier: 'Elite' | 'Major' | 'Rising';
  style: string;
  autoGenerated?: boolean;
}

export interface OcrFix {
  id: string;
  scope: 'players' | 'progression' | 'agents' | 'labels' | 'leagues' | 'meta';
  field: string;
  recordId: string;
  before: string;
  after: string;
  reason: string;
  severity: 'info' | 'warning' | 'error';
  autoFixed: boolean;
}

export interface DataAudit {
  generatedAt: string;
  totalPlayers: number;
  totalClubs: number;
  totalLeagues: number;
  fixes: OcrFix[];
  manualChecklist: { id: string; area: string; issue: string; action: string; severity: 'info' | 'warning' | 'error' }[];
  stats: {
    leagues: Record<string, number>;
    positions: Record<string, number>;
    classes: Record<string, number>;
    ageRange: [number, number];
    ratingRange: [number, number];
    clubsWithoutGk: number;
    duplicateNames: number;
  };
}

export interface SeedData {
  meta: SeedMeta;
  classTiers: ClassTier[];
  progression: ProgressionSystem;
  tsShop: TsTokenPackage[];
  burmeseLabels: Record<AbilityKey, string>;
  players: SeedPlayer[];
  clubs: ClubDef[];
  leagues: LeagueDef[];
  skills: SkillDef[];
  agents: AgentDef[];
  audit: DataAudit;
  version: string;
}

/* ------------------------------- Game state ------------------------------ */

export type GameMode = 'career' | 'club' | 'career_club';

export interface PlayerProfile {
  name: string;
  nationality: string;
  age: number;
  heightCm: number;
  weightKg: number;
  preferredFoot: 'Left' | 'Right' | 'Both';
  jerseyNumber: number;
  position: Position;
}

export interface PlayerAbilityState {
  xp: number;
  xpToNextLevel: number;
  level: number;
  availableAbilityPoints: number;
  /** TS tokens are shared, stored on the save. */
}

export interface PlayerSkills {
  /** skillId -> level 0..10 */
  levels: Record<string, number>;
  /** skillId -> training progress 0..100 toward next level */
  progress: Record<string, number>;
}

export interface ManagerState {
  /** club id managed */
  clubId: string;
  formation: FormationId;
  tactics: { mentality: 'Defensive' | 'Balanced' | 'Attacking'; pressing: 'Low' | 'Medium' | 'High'; tempo: 'Slow' | 'Normal' | 'Fast' };
  lineup: string[];
  transferBudgetM: number;
  wageBudgetK: number;
  academyLevel: number;
  youthPromotionCooldown: number;
  /** head coach hired from the coach market (drives a team-strength bonus) */
  coachId?: string;
  /** cumulative stadium upgrade spend (for the finance ledger) */
  stadiumInvestmentM?: number;
}

export type FormationId = '4-4-2' | '4-3-3' | '4-2-3-1' | '3-5-2' | '5-3-2' | '4-1-4-1';

export interface ClubFinance {
  clubId: string;
  balanceM: number;
  tvRevenueM: number;
  ticketRevenueM: number;
  jerseyRevenueM: number;
  prizeRevenueM: number;
  transferRevenueM: number;
  wageBillM: number;
  transferSpendM: number;
  stadiumLevel: number;
  ticketPrice: number;
  fanBaseM: number;
  /* ---- v5 economy: sponsorship / advertising, TV broadcast rights, coaches ---- */
  /** season sponsorship & advertising income (accrued through the season) */
  sponsorRevenueM?: number;
  /** live TV broadcast rights income (accrued through the season) */
  tvLiveRevenueM?: number;
  /** general market / merchandise income (accrued through the season) */
  marketRevenueM?: number;
  /** active sponsor deal value per season (£m) */
  sponsorDealM?: number;
  /** active live TV rights deal value per season (£m) */
  tvDealM?: number;
  /** number of sponsorship offers accepted */
  sponsorDealsSigned?: number;
  /** head coach / manager hire: id + annual salary (£m) */
  coachId?: string;
  coachSalaryM?: number;
  /** staff quality bonus 0..100 driving team performance */
  coachRating?: number;
  /** season the current sponsor/TV deal offers were generated for */
  dealSeason?: number;
}

export interface ContractState {
  playerId: string;
  clubId: string;
  wageK: number;
  lengthYears: number;
  goalBonusK: number;
  signingFeeK: number;
  releaseClauseM: number;
  startSeason: number;
  endSeason: number;
}

export interface TransferOffer {
  id: string;
  playerId: string;
  fromClubId: string;
  toClubId: string;
  feeM: number;
  wageK: number;
  lengthYears: number;
  goalBonusK: number;
  signingFeeK: number;
  releaseClauseM: number;
  agentId: string;
  agentFeeM: number;
  direction: 'in' | 'out';
  status: 'pending' | 'accepted' | 'rejected' | 'expired' | 'countered';
  createdDay: number;
  expiresDay: number;
  note: string;
  /** career player offers: 'career' (agent-generated bid for the user's player) */
  origin?: 'market' | 'career';
  /** career player offers: club that makes the bid (same as toClubId for career offers) */
  bidClubId?: string;
  /** career player offers: reason (season_end / mid_season / agent) */
  reason?: 'season_end' | 'mid_season' | 'agent';
}

export interface Fixture {
  id: string;
  competitionId: string;
  round: number;
  day: number;
  homeId: string;
  awayId: string;
  played: boolean;
  homeGoals?: number;
  awayGoals?: number;
  homePens?: number;
  awayPens?: number;
  attendance?: number;
}

export interface MatchEvent {
  minute: number;
  type: 'goal' | 'assist' | 'penalty_goal' | 'penalty_miss' | 'yellow' | 'red' | 'injury' | 'save' | 'chance';
  clubId: string;
  playerId?: string;
  playerName?: string;
  text: string;
}

export interface MatchResult {
  fixtureId: string;
  competitionId: string;
  homeId: string;
  awayId: string;
  homeGoals: number;
  awayGoals: number;
  homePens?: number;
  awayPens?: number;
  events: MatchEvent[];
  playerRating?: number;
  playerGoals?: number;
  playerAssists?: number;
  playerMinutes?: number;
  playerInjured?: boolean;
  attendance: number;
  playerOfMatch?: string;
  narrative: string;
}

export interface LeagueTableRow {
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
  form: ('W' | 'D' | 'L')[];
}

export interface CompetitionState {
  id: string;
  name: string;
  type: 'league' | 'cup' | 'european';
  leagueId?: string;
  table?: LeagueTableRow[];
  /** knockout: round -> fixtures; group/swiss: league phase table */
  stage: 'league' | 'league_phase' | 'round_of_16' | 'quarter_final' | 'semi_final' | 'final' | 'finished';
  winnerClubId?: string;
  fixtures: Fixture[];
}

export interface SocialPost {
  id: string;
  day: number;
  kind: 'headline' | 'fan' | 'pundit' | 'club' | 'transfer' | 'sponsor';
  author: string;
  text: string;
  likes: number;
  tone: 'positive' | 'neutral' | 'negative';
}

export interface NewsItem {
  id: string;
  day: number;
  category: 'match' | 'transfer' | 'injury' | 'media' | 'finance' | 'academy' | 'season' | 'training' | 'social' | 'contract' | 'club';
  title: string;
  body: string;
}

export interface InterviewOption {
  id: 'humble' | 'bold' | 'strategic';
  label: string;
  quote: string;
  effectText: string;
}

export interface Interview {
  id: string;
  day: number;
  outlet: string;
  question: string;
  options: InterviewOption[];
  answered?: 'humble' | 'bold' | 'strategic';
  resultText?: string;
  /** Set once the answer has been applied to state (prevents double-apply on reload). */
  resolved?: boolean;
}

export interface SkipLogEntry {
  id: string;
  day: number;
  kind: 'day' | 'batch' | 'stop';
  label: string;
  lines: string[];
  season: number;
  monthLabel: string;
}

export interface StopTrigger {
  id: string;
  day: number;
  kind: 'match_day' | 'transfer_offer' | 'interview' | 'major_injury' | 'window' | 'season_end' | 'contract' | 'career_offer' | 'career_intro' | 'promotion' | 'agent_offer' | 'new_debut';
  title: string;
  body: string;
  refId?: string;
}

export interface Injury {
  id: string;
  playerId: string;
  type: string;
  daysOut: number;
  daysRemaining: number;
  severity: 'minor' | 'moderate' | 'major';
  day: number;
}

export interface CareerPlayer {
  profile: PlayerProfile;
  abilities: Abilities;
  abilityState: PlayerAbilityState;
  skills: PlayerSkills;
  clubId: string;
  leagueId: string;
  jerseyNumber: number;
  morale: number;
  fitness: number;
  form: number;
  fame: number;
  followers: number;
  fans: number;
  reputation: number;
  trustManager: number;
  teamChemistry: number;
  sponsorInterest: number;
  goals: number;
  assists: number;
  apps: number;
  cleanSheets: number;
  ratingSum: number;
  seasonGoals: number;
  seasonAssists: number;
  seasonApps: number;
  careerGoals: number;
  careerAssists: number;
  careerApps: number;
  ballonDOrs: number;
  yellowCards: number;
  redCards: number;
  valueM: number;
  /** current class tier name (derived from rating, prime window aware) */
  class?: string;
  /** rating at the moment of the last class recalculation (for change news) */
  lastClassRating?: number;
  injury?: Injury;
  contract?: ContractState;
  isCareerPlayer: true;
  /** Starting Free Point allocation (80) snapshot for auditability */
  freePointAllocation: Partial<Record<AbilityKey, number>>;
}

export interface SeasonHistory {
  season: number;
  clubId: string;
  leagueId: string;
  leaguePosition: number;
  leaguePoints: number;
  goals: number;
  assists: number;
  apps: number;
  avgRating: number;
  trophies: string[];
  playerOfSeason: boolean;
}

export interface GameSave {
  id: string;
  ownerId: string;
  mode: GameMode;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
  currentDate: string; // ISO yyyy-mm-dd
  dayIndex: number; // 0 = start of 2002-03 pre-season (Jul 1 2002)
  season: number; // e.g. 2002 means 2002-03
  seasonPhase: 'pre_season' | 'league' | 'winter_window' | 'run_in' | 'season_end';
  currentSeasonIndex: number; // 0..24
  player?: CareerPlayer;
  manager?: ManagerState;
  finance?: ClubFinance;
  npc: Record<string, NpcState>;
  contracts: Record<string, ContractState>;
  transfers: TransferOffer[];
  fixtures: Fixture[];
  competitions: CompetitionState[];
  social: SocialPost[];
  news: NewsItem[];
  interviews: Interview[];
  pendingInterview?: Interview;
  skipLog: SkipLogEntry[];
  stopTriggers: StopTrigger[];
  injuries: Injury[];
  /** Last managed match result (for the post-match scoreboard modal). */
  lastMatch?: MatchResult;
  tsTokens: number;
  tsShopPurchases: { packageId: string; day: number; tsTokens: number }[];
  achievements: string[];
  history: SeasonHistory[];
  settings: { language: 'en' | 'my'; autoStop: boolean; sound: boolean };
  seededFrom: string;
  /**
   * career_club mode: the custom club created for this save. It is not part of the
   * shared seed, so the engines merge it into a per-save effective seed (withEffectiveSeed)
   * whenever they need club lookups (names, strength, stadium, league table rows...).
   */
  customClub?: ClubDef;
  /** id of the seed club the custom club replaced (keeps the league at its normal size). */
  replacedClubId?: string;
  /** academy / youth division the player is registered in (career start at 16-17) */
  academy?: AcademyState;
  /** agent representation (career modes): chosen agent, offers, reputation */
  agent?: AgentState;
  /** career transfer market: clubs bidding for the career player */
  careerOffers?: TransferOffer[];
  /** club renewal negotiation history for the career player */
  renewals?: { day: number; wageK: number; lengthYears: number; goalBonusK: number; releaseClauseM: number; signingFeeK: number; accepted: boolean }[];
  /** current season start year (v5: advances by 1 every advanceSeason(); equals `season`) */
  currentYear?: number;
  /** players whose debutYear is in the future (unborn pool, hidden from all lists) */
  futurePool?: FuturePlayer[];
  /** ids of players that entered the league this season (NEW DEBUT badge) */
  newDebutIds?: string[];
}

/** Youth academy registration for the career player. */
export interface AcademyState {
  /** registered in the youth league / academy XI */
  active: boolean;
  /** academy level 1..5 (affects development speed) */
  level: number;
  /** season the player was promoted to the first team (undefined = still in the academy) */
  promotedSeason?: number;
  /** day of the promotion (for the news timeline) */
  promotedDay?: number;
  /** days spent in the academy */
  days: number;
  /** youth matches played / goals */
  apps: number;
  goals: number;
  assists: number;
}

/** Agent representation state (career modes). */
export interface AgentState {
  /** the agent currently representing the career player */
  agentId: string;
  /** how much the agent rates the player (0..100) - grows with performances */
  standing: number;
  /** offers generated by the agent in the current window */
  offersGenerated: number;
  /** total offers generated so far */
  totalOffers: number;
  /** last day an offer was generated */
  lastOfferDay?: number;
  /** pending contract renewal request from the agent (club mode) */
  renewalRequest?: { wageK: number; lengthYears: number; goalBonusK: number; releaseClauseM: number; signingFeeK: number; reason: string; day: number };
}

/** A player waiting for his debut year: hidden from current-season squads/transfer lists. */
export interface FuturePlayer {
  id: string;
  name: string;
  position: string;
  clubId: string;
  leagueId: string;
  debutYear: number;
  startingAge: number;
  rating: number;
  potential: number;
  class: string;
  peakClass: string;
  declineStartAge: number;
  primeStartYear: number;
  primeEndYear: number;
  abilities: Abilities;
  /** true when the player comes from the curated seed (P001-P786). */
  curated?: boolean;
  /** generated squad filler for a thin club (hidden from user lists) */
  awaySquad?: boolean;
}

export interface NpcState {
  id: string;
  name: string;
  age: number;
  position: string;
  clubId: string;
  leagueId: string;
  rating: number;
  potential: number;
  class: string;
  peakClass: string;
  declineStartAge: number;
  primeStartYear: number;
  primeEndYear: number;
  abilities: Abilities;
  xp: number;
  xpToNextLevel: number;
  availableAbilityPoints: number;
  form: number;
  morale: number;
  injury?: Injury;
  seasonGoals: number;
  seasonAssists: number;
  careerGoals: number;
  careerAssists: number;
  seasonApps: number;
  valueM: number;
  wageK: number;
  /** growth multiplier 0..1.5 - adjusted by training, form, injuries */
  growthModifier: number;
  /** whether this is a generated youth academy graduate */
  generated?: boolean;
  /** year the player entered the league (for the NEW DEBUT badge). */
  debutYear?: number;
  /** true during the season the player made his debut (NEW DEBUT badge). */
  isNewDebut?: boolean;
  /** generated squad filler for a thin/foreign club: plays for that club but is hidden from the user's squad & market */
  awaySquad?: boolean;
  /** true when the player was pulled up from the future/unborn pool (debutYear reached). */
  fromFuturePool?: boolean;
}

export interface SaveSlotSummary {
  id: string;
  mode: GameMode;
  playerName: string;
  clubName: string;
  season: number;
  day: number;
  updatedAt: string;
}
