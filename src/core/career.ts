/* ============================================================================
 * Career: academy, promotion, class, agent representation and transfer offers.
 *   - The career player starts at 16-17 in the youth academy (youth league).
 *   - A strong prospect is promoted to the first team at 17+ (rating threshold).
 *   - Class tier (Rare -> Special -> Rising Star -> World Class -> Legendary)
 *     follows the overall rating and drives goal/assist involvement (match.ts).
 *   - An agent represents the player: generates offers from AI clubs when he
 *     is performing, at the season end / mid-season window, and when the player
 *     is transfer-listed.
 *   - Club renewal negotiation: wage / goal bonus / contract length / release
 *     clause scale with the player's value and class.
 * ========================================================================== */
import type { AgentDef, AgentState, GameSave, NpcState, SeedData, TransferOffer } from './types';
import { RNG, clamp, round1, uid } from './util';
import { calcOverall, classNameForRating, playerValueM, wageKFor } from './abilities';
import { pickAgentFor } from './transfers';
import { transferFeeM } from './economy';

/** Overall rating of the career player. */
export function careerOverall(save: GameSave): number {
  const p = save.player;
  return p ? calcOverall(p.abilities, p.profile.position) : 0;
}

/** Current class tier name of the career player. */
export function careerClass(save: GameSave, seed: SeedData): string {
  const p = save.player;
  if (!p) return 'Rare Class';
  const ovr = careerOverall(save);
  return classNameForRating(ovr, save.season, p.profile.age >= 24 ? save.season : save.season + 2, save.season + 10, 'World Class', seed.classTiers);
}

/** Recalculate the stored class; returns the new class (and whether it changed). */
export function refreshCareerClass(save: GameSave, seed: SeedData): { cls: string; changed: boolean; before: string } {
  const p = save.player;
  if (!p) return { cls: 'Rare Class', changed: false, before: '' };
  const before = p.class ?? 'Rare Class';
  const cls = careerClass(save, seed);
  p.class = cls;
  p.lastClassRating = careerOverall(save);
  return { cls, changed: cls !== before, before };
}

/** Create the academy registration for a new career player. */
export function initAcademy(age: number): { active: boolean; level: number; days: number; apps: number; goals: number; assists: number } {
  return { active: age <= 17, level: 1, days: 0, apps: 0, goals: 0, assists: 0 };
}

/** Minimum rating to be promoted from the academy to the first team. */
export const PROMOTION_RATING = 62;
/** Minimum age for first-team promotion. */
export const PROMOTION_AGE = 17;

/**
 * Daily academy tick: development + promotion check.
 * A 16-17 year old with good ability (>= PROMOTION_RATING) is called up to the first
 * team once he is 17. Returns true when the player was promoted today.
 */
export function tickAcademy(save: GameSave, seed: SeedData, rng: RNG): boolean {
  const p = save.player;
  const ac = save.academy;
  if (!p || !ac || !ac.active) return false;
  ac.days += 1;
  const ovr = careerOverall(save);
  if (p.profile.age >= PROMOTION_AGE && ovr >= PROMOTION_RATING) {
    ac.active = false;
    ac.promotedSeason = save.season;
    ac.promotedDay = save.dayIndex;
    p.trustManager = clamp(p.trustManager + 15, 0, 100);
    p.morale = clamp(p.morale + 10, 0, 100);
    // first-team contract: development wage until 18
    const wageK = Math.round(wageKFor(ovr, p.profile.age) * 10) / 10;
    p.contract = { playerId: 'CAREER', clubId: p.clubId, wageK, lengthYears: 3, goalBonusK: Math.round(wageK * 0.15), signingFeeK: 0, releaseClauseM: round1(Math.max(1, p.valueM * 2)), startSeason: save.season, endSeason: save.season + 3 };
    return true;
  }
  // age 19: the academy gives way to the first team regardless of rating
  if (p.profile.age >= 19) {
    ac.active = false;
    ac.promotedSeason = save.season;
    ac.promotedDay = save.dayIndex;
    const wageK = Math.round(wageKFor(ovr, p.profile.age) * 10) / 10;
    p.contract = { playerId: 'CAREER', clubId: p.clubId, wageK, lengthYears: 2, goalBonusK: Math.round(wageK * 0.1), signingFeeK: 0, releaseClauseM: round1(Math.max(1, p.valueM * 2)), startSeason: save.season, endSeason: save.season + 2 };
    return true;
  }
  return false;
}

/* --------------------------------- Agent ---------------------------------- */

/** The career player's agent: the best fit for his current rating / class. */
export function assignAgentForCareer(save: GameSave, seed: SeedData, rng: RNG): AgentDef {
  const p = save.player;
  const ovr = p ? careerOverall(save) : 60;
  const fake = { rating: ovr, age: p?.profile.age ?? 17 } as NpcState;
  return pickAgentFor(fake, seed, rng);
}

/** Agent standing grows with performances (0..100). */
export function bumpAgentStanding(save: GameSave, delta: number): void {
  const a = save.agent;
  if (!a) return;
  a.standing = clamp(a.standing + delta, 0, 100);
}

/** Current class tier rank (0..4) for the career player. */
export function classRank(cls: string): number {
  const order = ['Rare Class', 'Special Class', 'Rising Star Class', 'World Class', 'Legendary Class'];
  const i = order.indexOf(cls);
  return i < 0 ? 0 : i;
}

/** Number of agent-generated offers to produce at the season end / mid-season. */
export function offersToGenerate(save: GameSave, seed: SeedData): number {
  const p = save.player;
  const a = save.agent;
  if (!p || !a) return 0;
  const ovr = careerOverall(save);
  const cls = p.class ?? 'Rare Class';
  const rank = classRank(cls);
  // agent standing + class drive the offer count
  let n = 0;
  if (a.standing >= 55 || rank >= 1) n = 1;
  if (a.standing >= 72 || rank >= 2) n = 2;
  if (a.standing >= 86 || rank >= 3) n = 3;
  if (rank >= 4) n = 4;
  // a player who barely played and is unknown gets nothing
  if (p.seasonApps < 5 && p.fame < 15 && rank < 2) n = 0;
  if (save.academy?.active) n = 0;
  return n;
}

/**
 * Generate transfer offers for the career player from AI clubs.
 * `reason`: 'season_end' (end of season review), 'mid_season' (January window / strong form),
 * 'agent' (agent found a club after strong performances).
 */
export function generateCareerOffers(save: GameSave, seed: SeedData, rng: RNG, reason: 'season_end' | 'mid_season' | 'agent', count?: number): TransferOffer[] {
  const p = save.player;
  const a = save.agent;
  if (!p || !a) return [];
  const ovr = careerOverall(save);
  const cls = p.class ?? 'Rare Class';
  const rank = classRank(cls);
  const n = count ?? offersToGenerate(save, seed);
  if (n <= 0) return [];
  const agent = seed.agents.find((x) => x.id === a.agentId) ?? seed.agents[0];
  const myClubId = p.clubId;
  const myClub = seed.clubs.find((c) => c.id === myClubId);
  const myLeague = myClub?.leagueId ?? p.leagueId;
  // clubs interested: stronger than the current club for good players; the elite for legends
  // v5: interested clubs are curated clubs from the two-tier 10-league pyramid (tier-2 sides can buy too)
  const pool = seed.clubs.filter((c) => c.id !== myClubId && !c.isGenerated && seed.leagues.some((l) => l.id === c.leagueId));
  const candidates = pool
    .map((c) => ({ c, score: c.strength + (c.isTopClub ? 8 : 0) + rng.int(-6, 6) }))
    .filter(({ c }) => {
      if (rank >= 4) return c.strength >= 78; // legends: elite clubs only
      if (rank >= 3) return c.strength >= 74;
      if (rank >= 2) return c.strength >= (myClub?.strength ?? 70) - 2;
      if (rank >= 1) return c.strength >= (myClub?.strength ?? 70) - 6 && c.leagueId !== myLeague;
      return c.strength >= (myClub?.strength ?? 70) - 4;
    })
    .sort((x, y) => y.score - x.score);
  if (!candidates.length) return [];
  const out: TransferOffer[] = [];
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    const pick = candidates.find((x) => !used.has(x.c.id));
    if (!pick) break;
    used.add(pick.c.id);
    const buyer = pick.c;
    const fee = round1(Math.max(0.3, transferFeeM({ valueM: p.valueM, rating: ovr, age: p.profile.age } as NpcState, agent.power, !!myClub?.isTopClub) * rng.float(0.9, 1.2) * (rank >= 3 ? 1.15 : 1)));
    const wageK = Math.round(wageKFor(ovr, p.profile.age) * (1.1 + rank * 0.08 + (agent.power - 60) / 400) * rng.float(0.95, 1.15));
    const years = p.profile.age <= 23 ? 5 : p.profile.age <= 29 ? 4 : 2;
    out.push({
      id: uid('OF'), playerId: 'CAREER', fromClubId: myClubId, toClubId: buyer.id, feeM: fee, wageK,
      lengthYears: years, goalBonusK: Math.round(wageK * 0.15), signingFeeK: Math.round(wageK * 3),
      releaseClauseM: round1(fee * 2.2), agentId: agent.id, agentFeeM: round1(fee * agent.feePct / 100),
      direction: 'out', status: 'pending', createdDay: save.dayIndex, expiresDay: save.dayIndex + (reason === 'season_end' ? 14 : 7),
      note: `${buyer.name} (${seed.leagues.find((l) => l.id === buyer.leagueId)?.name ?? buyer.leagueId}) have made an offer through ${agent.name}.`,
      origin: 'career', bidClubId: buyer.id, reason,
    });
  }
  if (out.length) {
    save.careerOffers = [...out, ...(save.careerOffers ?? [])].slice(0, 12);
    a.offersGenerated += out.length;
    a.totalOffers += out.length;
    a.lastOfferDay = save.dayIndex;
  }
  return out;
}

/** Agent standing change after a match performance. */
export function agentStandingAfterMatch(rating: number, goals: number, assists: number): number {
  return (rating >= 7.5 ? 2 : rating >= 6.8 ? 1 : rating < 5.8 ? -1 : 0) + goals * 1.5 + assists * 1;
}

/** Refresh the agent assignment when the player outgrows his agent. */
export function refreshAgentForCareer(save: GameSave, seed: SeedData, rng: RNG): { agent: AgentDef; changed: boolean } {
  const a = save.agent;
  const p = save.player;
  if (!a || !p) return { agent: seed.agents[0], changed: false };
  const cur = seed.agents.find((x) => x.id === a.agentId) ?? seed.agents[0];
  const best = assignAgentForCareer(save, seed, rng);
  if (best.tier === 'Elite' && cur.tier !== 'Elite' && (p.class === 'World Class' || p.class === 'Legendary Class' || careerOverall(save) >= 86)) {
    a.agentId = best.id;
    return { agent: best, changed: true };
  }
  return { agent: cur, changed: false };
}

/* ------------------------------ Renewal terms ------------------------------ */

export interface RenewalTerms {
  wageK: number;
  goalBonusK: number;
  lengthYears: number;
  releaseClauseM: number;
  signingFeeK: number;
  /** minimum the agent accepts */
  minWageK: number;
  minReleaseClauseM: number;
}

/** Current value- and class-based renewal expectations for the career player. */
export function renewalTermsFor(save: GameSave, seed?: SeedData): RenewalTerms {
  const p = save.player!;
  const ovr = careerOverall(save);
  const cls = p.class ?? 'Rare Class';
  const rank = classRank(cls);
  const base = wageKFor(ovr, p.profile.age);
  const wageK = Math.round(base * (1.15 + rank * 0.1) * 10) / 10;
  const value = playerValueM(ovr, p.profile.age, Math.min(99, ovr + 10));
  const releaseClauseM = round1(Math.max(1, value * (1.8 + rank * 0.25)));
  return {
    wageK,
    goalBonusK: Math.round(wageK * 0.18),
    lengthYears: p.profile.age <= 24 ? 5 : p.profile.age <= 30 ? 4 : 2,
    releaseClauseM,
    signingFeeK: Math.round(wageK * 2.5),
    minWageK: Math.round(base * (0.95 + rank * 0.08)),
    minReleaseClauseM: round1(Math.max(1, value * (1.2 + rank * 0.2))),
  };
}

/**
 * Renew the career player's contract with the current club.
 * The agent accepts when wage / release clause meet the value-based expectations.
 */
export function renewCareerContract(save: GameSave, terms: { wageK: number; lengthYears: number; goalBonusK: number; releaseClauseM: number; signingFeeK: number }, rng: RNG): { ok: boolean; message: string } {
  const p = save.player;
  if (!p) return { ok: false, message: 'No career player.' };
  const exp = renewalTermsFor(save);
  if (terms.wageK < exp.minWageK) return { ok: false, message: `Agent rejects: needs at least £${exp.minWageK}k/week (offered £${terms.wageK}k).` };
  if (terms.releaseClauseM < exp.minReleaseClauseM) return { ok: false, message: `Agent rejects: release clause must be at least £${exp.minReleaseClauseM}m.` };
  if (terms.lengthYears < 1 || terms.lengthYears > 6) return { ok: false, message: 'Contract length must be 1-6 years.' };
  p.contract = {
    playerId: 'CAREER', clubId: p.clubId, wageK: terms.wageK, lengthYears: terms.lengthYears, goalBonusK: terms.goalBonusK,
    signingFeeK: terms.signingFeeK, releaseClauseM: terms.releaseClauseM, startSeason: save.season, endSeason: save.season + terms.lengthYears,
  };
  p.morale = clamp(p.morale + 10, 0, 100);
  p.trustManager = clamp(p.trustManager + 8, 0, 100);
  save.renewals = [...(save.renewals ?? []), { day: save.dayIndex, wageK: terms.wageK, lengthYears: terms.lengthYears, goalBonusK: terms.goalBonusK, releaseClauseM: terms.releaseClauseM, signingFeeK: terms.signingFeeK, accepted: true }];
  if (save.agent?.renewalRequest) save.agent.renewalRequest = undefined;
  return { ok: true, message: `Signed a new ${terms.lengthYears}-year deal at £${terms.wageK}k/week (release clause £${terms.releaseClauseM}m).` };
}

/**
 * The agent asks the club for a renegotiation when the player's value has outgrown his
 * contract (wage below the value-based expectation). Used in Club / Career Club modes.
 */
export function maybeAgentRenewalRequest(save: GameSave, seed: SeedData, rng: RNG): boolean {
  const p = save.player;
  const a = save.agent;
  if (!p || !a || !p.contract) return false;
  if (a.renewalRequest) return false;
  if (save.academy?.active) return false;
  const exp = renewalTermsFor(save, seed);
  // the player's value has grown: his wage is far below the expectation
  if (p.contract.wageK < exp.wageK * 0.7 || p.valueM >= p.contract.releaseClauseM * 0.9) {
    a.renewalRequest = { wageK: exp.wageK, lengthYears: exp.lengthYears, goalBonusK: exp.goalBonusK, releaseClauseM: exp.releaseClauseM, signingFeeK: exp.signingFeeK, reason: `${p.profile.name}'s value has risen to £${p.valueM.toFixed(1)}m — the agent wants improved terms.`, day: save.dayIndex };
    return true;
  }
  return false;
}

/** Accept the career player's transfer offer (he moves to the bidding club). */
export function acceptCareerOffer(save: GameSave, offer: TransferOffer, seed: SeedData, rng: RNG): string {
  const p = save.player;
  if (!p) return 'No career player.';
  const buyer = seed.clubs.find((c) => c.id === offer.toClubId);
  if (!buyer) return 'Club not found.';
  // the old club receives the fee (finance when the player's club is managed)
  if (save.finance && save.manager && save.manager.clubId === p.clubId) {
    save.finance.balanceM = round1(save.finance.balanceM + offer.feeM);
    save.finance.transferRevenueM = round1(save.finance.transferRevenueM + offer.feeM);
  }
  p.clubId = buyer.id;
  p.leagueId = buyer.leagueId;
  p.contract = { playerId: 'CAREER', clubId: buyer.id, wageK: offer.wageK, lengthYears: offer.lengthYears, goalBonusK: offer.goalBonusK, signingFeeK: offer.signingFeeK, releaseClauseM: offer.releaseClauseM, startSeason: save.season, endSeason: save.season + offer.lengthYears };
  p.morale = clamp(p.morale + 12, 0, 100);
  p.fame = clamp(p.fame + 4, 0, 100);
  p.valueM = round1(p.valueM * 1.05);
  offer.status = 'accepted';
  save.careerOffers = (save.careerOffers ?? []).map((o) => (o.id === offer.id ? offer : { ...o, status: o.status === 'pending' ? 'rejected' : o.status }));
  if (save.manager) {
    save.manager.clubId = buyer.id;
    // career mode: the manager object mirrors the player's club for fixtures/lineup
    save.manager.lineup = [];
  }
  if (save.finance) {
    // career club: the club is sold? keep the club as the player's new club
  }
  return `${p.profile.name} signs for ${buyer.name}! £${offer.feeM}m transfer, £${offer.wageK}k/week for ${offer.lengthYears} years.`;
}

/** Reject a career offer. */
export function rejectCareerOffer(save: GameSave, offerId: string): void {
  save.careerOffers = (save.careerOffers ?? []).map((o) => (o.id === offerId ? { ...o, status: 'rejected' } : o));
}

/** Expire stale career offers. */
export function expireCareerOffers(save: GameSave): TransferOffer[] {
  const expired: TransferOffer[] = [];
  for (const o of save.careerOffers ?? []) {
    if (o.status === 'pending' && save.dayIndex > o.expiresDay) { o.status = 'expired'; expired.push(o); }
  }
  return expired;
}

/** Agent state factory for a new career player. */
export function initAgent(agentId: string): AgentState {
  return { agentId, standing: 30, offersGenerated: 0, totalOffers: 0 };
}
