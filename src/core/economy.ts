/* ============================================================================
 * Economy engine (£ GBP): club finances, wages, tickets, TV, jersey sales,
 * prize money and transfer fees (spec §6).
 * ========================================================================== */
import type { ClubDef, ClubFinance, LeagueTableRow, NpcState, SeedData } from './types';
import { ECONOMY } from './constants';
import { clamp, round1 } from './util';

export function initFinance(club: ClubDef, npcs: Record<string, NpcState>): ClubFinance {
  const squad = Object.values(npcs).filter((p) => p.clubId === club.id);
  const wageBillM = round1(squad.reduce((s, p) => s + p.wageK, 0) / 1000);
  return {
    clubId: club.id,
    balanceM: club.budgetM,
    tvRevenueM: 0, ticketRevenueM: 0, jerseyRevenueM: 0, prizeRevenueM: 0, transferRevenueM: 0,
    wageBillM, transferSpendM: 0,
    stadiumLevel: 1, ticketPrice: club.ticketPrice, fanBaseM: round1(club.reputation / 100 * (club.isTopClub ? 4.5 : 1.2) + 0.2),
  };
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
  const pool: Record<string, number> = { PL: 175, LL: 120, SA: 110, BL: 100, L1: 85 };
  const max = pool[leagueId] ?? 100;
  const [min] = ECONOMY.tvLiveRangeM;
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

/** Daily club running costs (stadium, staff). */
export function dailyRunningCostM(club: ClubDef, finance: ClubFinance): number {
  return round1((0.045 + finance.stadiumLevel * 0.012) * (club.isTopClub ? 1.6 : 1));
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
export function seasonFinanceReport(seed: SeedData, finance: ClubFinance, clubId: string, table: LeagueTableRow[], leagueId: string): { tvM: number; prizeM: number; jerseyM: number; totalM: number } {
  const sorted = [...table].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga));
  const pos = Math.max(1, sorted.findIndex((r) => r.clubId === clubId) + 1);
  const tvM = tvRevenueFor(leagueId, pos);
  const prizeM = prizeMoneyForPosition(pos, table.length);
  const jerseyM = jerseyRevenueFor(finance);
  finance.tvRevenueM = round1(finance.tvRevenueM + tvM);
  finance.prizeRevenueM = round1(finance.prizeRevenueM + prizeM);
  finance.jerseyRevenueM = round1(finance.jerseyRevenueM + jerseyM);
  earn(finance, tvM + prizeM + jerseyM);
  return { tvM, prizeM, jerseyM, totalM: round1(tvM + prizeM + jerseyM) };
}
