/* ============================================================================
 * Economy engine (£ GBP): club finances, wages, tickets, TV, jersey sales,
 * prize money and transfer fees (spec §6).
 * ========================================================================== */
import type { ClubDef, ClubFinance, LeagueTableRow, NpcState, SeedData } from './types';
import { ECONOMY, LEAGUE_DEFS, SPONSOR_TEMPLATES, TV_TEMPLATES } from './constants';
import { clamp, round1 } from './util';

export function initFinance(club: ClubDef, npcs: Record<string, NpcState>): ClubFinance {
  const squad = Object.values(npcs).filter((p) => p.clubId === club.id);
  const wageBillM = round1(squad.reduce((s, p) => s + p.wageK, 0) / 1000);
  const league = LEAGUE_DEFS.find((l) => l.id === club.leagueId);
  const tierFactor = league?.tier === 2 ? 0.55 : 1;
  return {
    clubId: club.id,
    balanceM: club.budgetM,
    tvRevenueM: 0, ticketRevenueM: 0, jerseyRevenueM: 0, prizeRevenueM: 0, transferRevenueM: 0,
    wageBillM, transferSpendM: 0,
    stadiumLevel: 1, ticketPrice: club.ticketPrice, fanBaseM: round1(club.reputation / 100 * (club.isTopClub ? 4.5 : 1.2) * tierFactor + 0.2),
    sponsorRevenueM: 0, tvLiveRevenueM: 0, marketRevenueM: 0, sponsorDealM: 0, tvDealM: 0, sponsorDealsSigned: 0,
  };
}

/* -------------------- v5: sponsorship, live TV & market income -------------------- */

/** League TV pool for the club's division (tier 2 pools are much smaller). */
export function leaguePoolM(leagueId: string): number {
  return LEAGUE_DEFS.find((l) => l.id === leagueId)?.tvPoolM ?? 100;
}

/** A sponsorship / advertising deal offer for the club in the current season. */
export interface DealOffer {
  id: string;
  kind: 'sponsor' | 'tv';
  tier: string;
  label: string;
  /** value per season in £m */
  valueM: number;
  years: number;
  /** short description shown in the offer card */
  blurb: string;
}

/** Generate the sponsor & TV deal offers available to a club for a season (deterministic). */
export function dealOffersFor(club: ClubDef, leagueId: string, season: number, salt = 0): DealOffer[] {
  const pool = leaguePoolM(leagueId);
  const rep = clamp(club.reputation / 100, 0.3, 1);
  const league = LEAGUE_DEFS.find((l) => l.id === leagueId);
  const tierMult = league?.tier === 2 ? 0.5 : 1;
  const baseSponsor = pool * ECONOMY.sponsorShareOfPool * tierMult * (0.35 + rep * 0.65);
  const baseTv = pool * ECONOMY.tvLiveShareOfPool * tierMult * (0.35 + rep * 0.65);
  const jitter = (n: number, i: number) => 0.9 + ((Math.abs(Math.sin((season * 31 + salt * 17 + i * 13 + club.id.length * 7)) * 10000) % 1) * 0.25);
  const out: DealOffer[] = [];
  SPONSOR_TEMPLATES.forEach((t, i) => {
    out.push({
      id: `SP-${season}-${i}-${club.id.slice(-3)}`,
      kind: 'sponsor',
      tier: t.tier,
      label: `${t.label} sponsorship`,
      valueM: round1(Math.max(0.3, baseSponsor * t.mult * jitter(1, i))),
      years: t.tier === 'Global' ? 3 : t.tier === 'National' ? 2 : 1,
      blurb: `${t.tier} sponsor & advertising deal — shirt, stadium and digital advertising rights.`,
    });
  });
  TV_TEMPLATES.forEach((t, i) => {
    out.push({
      id: `TV-${season}-${i}-${club.id.slice(-3)}`,
      kind: 'tv',
      tier: t.tier,
      label: `${t.label} live TV rights`,
      valueM: round1(Math.max(0.3, baseTv * t.mult * jitter(2, i + 5))),
      years: t.tier === 'Premium' ? 3 : t.tier === 'Enhanced' ? 2 : 1,
      blurb: `${t.tier} live broadcast rights — live match fees and highlights income.`,
    });
  });
  return out;
}

/** Sign a deal: sets the active deal value (replacing the same kind) and counts it. */
export function signDeal(finance: ClubFinance, offer: DealOffer): void {
  if (offer.kind === 'sponsor') finance.sponsorDealM = offer.valueM;
  else finance.tvDealM = offer.valueM;
  finance.sponsorDealsSigned = (finance.sponsorDealsSigned ?? 0) + 1;
}

/** Daily accrual of sponsor, live TV and market income (£m per day). */
export function dailyCommercialIncomeM(finance: ClubFinance, club: ClubDef): { sponsorM: number; tvLiveM: number; marketM: number } {
  const days = 365;
  const sponsorM = (finance.sponsorDealM ?? 0) / days;
  const tvLiveM = (finance.tvDealM ?? 0) / days;
  // general market / merchandise income scales with the fan base and reputation
  const marketM = (finance.fanBaseM * ECONOMY.jerseyRevenuePerFan * 0.25 + club.reputation * 0.004) / days * (finance.stadiumLevel >= 3 ? 1.1 : 1);
  return { sponsorM, tvLiveM, marketM };
}

/** Stadium upgrade cost for the next level, or null when maxed out. */
export function stadiumUpgradeCostM(level: number): number | null {
  const idx = Math.max(0, Math.min(ECONOMY.stadiumUpgradeCostM.length - 1, level - 1));
  if (level >= ECONOMY.stadiumMaxLevel) return null;
  return ECONOMY.stadiumUpgradeCostM[idx];
}

/** Effective stadium capacity for a club at a given stadium level. */
export function stadiumCapacityAt(club: ClubDef, level: number): number {
  return Math.round(club.stadiumCapacity * (1 + (level - 1) * ECONOMY.stadiumCapacityPerLevel));
}

/** Coach bonus multiplier applied to the managed team's strength. */
export function coachBonusMult(coachRating: number | undefined): number {
  if (!coachRating) return 1;
  return 1 + clamp((coachRating - 60) / 100, 0, 0.4) * ECONOMY.coachBonusScale;
}

/** Recalculate the annualised weekly wage bill (in £m per season) from contracts/NPC wages. */
export function recomputeWageBill(finance: ClubFinance, clubId: string, npcs: Record<string, NpcState>): number {
  const squad = Object.values(npcs).filter((p) => p.clubId === clubId);
  // wageK is per week -> annual in £m = wageK * 52 / 1000
  finance.wageBillM = round1(squad.reduce((s, p) => s + p.wageK, 0) * 52 / 1000);
  return finance.wageBillM;
}

/** Daily wage outflow (£m/day). */
export function dailyWageCostM(finance: ClubFinance): number {
  return finance.wageBillM / 365;
}

/** Home ticket revenue for one match. */
export function matchTicketRevenueM(club: ClubDef, finance: ClubFinance, attendance: number): number {
  const price = finance.ticketPrice * (1 + (finance.stadiumLevel - 1) * 0.12);
  return round1(attendance * price / 1_000_000 * 10) / 10;
}

/** Away ticket share for the travelling club (8% of gate). */
export function awayTicketShareM(club: ClubDef, finance: ClubFinance, attendance: number): number {
  return round1(matchTicketRevenueM(club, finance, attendance) * ECONOMY.awaySharePct * 10) / 10;
}

/** Annual TV money (paid at season end based on final league position). */
export function tvRevenueFor(leagueId: string, position: number): number {
  const max = leaguePoolM(leagueId);
  const [minBase] = ECONOMY.tvLiveRangeM;
  // tier-2 pools are far smaller: scale the floor with the pool as well
  const min = Math.min(minBase, max * 0.35);
  const share = clamp(1 - (position - 1) / 20, 0, 1);
  return round1(min + (max - min) * Math.pow(share, 1.35));
}

/** Prize money per league position. */
export function prizeMoneyForPosition(position: number, teams: number): number {
  return round1(ECONOMY.prizeMoneyPerPositionM * (teams - position + 1));
}

/** Jersey sales: per season based on fan base and player fame. */
export function jerseyRevenueFor(finance: ClubFinance, starFame = 0): number {
  return round1(finance.fanBaseM * ECONOMY.jerseyRevenuePerFan * (1 + starFame / 200));
}

/** Daily club running costs (stadium, staff, coach). */
export function dailyRunningCostM(club: ClubDef, finance: ClubFinance): number {
  const coach = (finance.coachSalaryM ?? 0) / 365;
  return round1((0.045 + finance.stadiumLevel * 0.012) * (club.isTopClub ? 1.6 : 1) + coach);
}

/** Transfer fee for a player (fee = value * multiplier adjusted by agent power and club standing). */
export function transferFeeM(player: NpcState, agentPower: number, sellerIsTopClub: boolean): number {
  const mult = 1 + (agentPower - 70) / 200 + (sellerIsTopClub ? 0.15 : 0);
  return Math.max(0.2, round1(player.valueM * clamp(mult, 0.85, 1.6)));
}

export function canAfford(finance: ClubFinance, feeM: number): boolean {
  return finance.balanceM >= feeM;
}

export function spend(finance: ClubFinance, amountM: number): boolean {
  if (finance.balanceM < amountM) return false;
  finance.balanceM = round1(finance.balanceM - amountM);
  return true;
}

export function earn(finance: ClubFinance, amountM: number): void {
  finance.balanceM = round1(finance.balanceM + amountM);
}

/** Build the season finance report for the club after a league finishes. */
export function seasonFinanceReport(seed: SeedData, finance: ClubFinance, clubId: string, table: LeagueTableRow[], leagueId: string): { tvM: number; prizeM: number; jerseyM: number; sponsorM: number; tvLiveM: number; marketM: number; totalM: number } {
  const sorted = [...table].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga));
  const pos = Math.max(1, sorted.findIndex((r) => r.clubId === clubId) + 1);
  const tvM = tvRevenueFor(leagueId, pos);
  const prizeM = prizeMoneyForPosition(pos, table.length);
  const jerseyM = jerseyRevenueFor(finance);
  // v5 commercial income accrued through the season (sponsor, live TV, market)
  const sponsorM = round1(finance.sponsorRevenueM ?? 0);
  const tvLiveM = round1(finance.tvLiveRevenueM ?? 0);
  const marketM = round1(finance.marketRevenueM ?? 0);
  finance.tvRevenueM = round1(finance.tvRevenueM + tvM);
  finance.prizeRevenueM = round1(finance.prizeRevenueM + prizeM);
  finance.jerseyRevenueM = round1(finance.jerseyRevenueM + jerseyM);
  earn(finance, tvM + prizeM + jerseyM);
  return { tvM, prizeM, jerseyM, sponsorM, tvLiveM, marketM, totalM: round1(tvM + prizeM + jerseyM + sponsorM + tvLiveM + marketM) };
}
