/* ============================================================================
 * Day Skip Simulation engine (spec §3).
 *   - tickDay(): one calendar day of training, recovery, wages, deadlines,
 *     NPC checkpoints, social/news, injuries, contract ticks.
 *   - runDays(): batch skip with auto-stop / interrupt triggers:
 *       match_day, transfer_offer, interview, major_injury, window, season_end
 *   - skipToMatchDay / skipWeek / skipMonth / skipToSeasonEnd helpers.
 * ========================================================================== */
import type { GameSave, LeagueTableRow, NpcState, SeedData, SkipLogEntry, StopTrigger, TransferOffer } from './types';
import { RNG, clamp, round1, uid, fmtDateShort, dayIndexToDate, dateToIso, SEASON_DAYS } from './util';
import { applyNpcGrowth, calcOverall, playerValueM, trainingTick, addXp, wageKFor } from './abilities';
import { dailyCommercialIncomeM, dailyRunningCostM, dailyWageCostM, recomputeWageBill } from './economy';
import { isTransferWindow, isWindowDeadline, nextFixtureDay, fixturesOnDay } from './calendar';
import { simulateMatchday } from './matchday';
import { addNews, dailyHeadline, dailySocial, makeInterview } from './media';
import { pickDailySkillFocus, trainSkillDaily } from './skills';
import { expireOffers, buildOutgoingOffer, buildIncomingOffer, pickAgentFor, simulateAiTransfer } from './transfers';
import { endSeason, type SeasonEndReport } from './season';
import { sortTable } from './calendar';
import {
  bumpAgentStanding, expireCareerOffers, generateCareerOffers, maybeAgentRenewalRequest, refreshAgentForCareer,
  refreshCareerClass, tickAcademy,
} from './career';

export interface DayOutcome {
  date: string;
  lines: string[];
  stopTriggers: StopTrigger[];
  seasonEnded: boolean;
  seasonReport?: SeasonEndReport;
  playerGoals?: number;
  matchSummary?: { opponent: string; gf: number; ga: number; result: 'W' | 'D' | 'L'; comp: string; pens?: string };
}

export interface RunDaysResult {
  daysSimulated: number;
  entries: SkipLogEntry[];
  stopTriggers: StopTrigger[];
  seasonEnded: boolean;
  seasonReport?: SeasonEndReport;
  lastDay?: DayOutcome;
  matches: { day: number; label: string }[];
}

function pushLog(save: GameSave, entry: Omit<SkipLogEntry, 'id' | 'season' | 'monthLabel'>): void {
  const d = dayIndexToDate(save.season, entry.day);
  const monthLabel = d.toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  save.skipLog.unshift({ id: uid('LOG'), season: save.season, monthLabel, ...entry });
  if (save.skipLog.length > 200) save.skipLog.length = 200;
}

/** Tick one day. Mutates `save`. */
export function tickDay(save: GameSave, seed: SeedData, rng: RNG, opts?: { allowMatch?: boolean }): DayOutcome {
  const lines: string[] = [];
  const stopTriggers: StopTrigger[] = [];
  save.dayIndex += 1;
  save.currentDate = dateToIso(dayIndexToDate(save.season, save.dayIndex));
  const date = save.currentDate;
  const day = save.dayIndex;

  // season phase
  if (day > SEASON_DAYS) {
    // should be handled by caller; clamp safety
    save.dayIndex = SEASON_DAYS;
  }
  const window = isTransferWindow(day);
  if (day <= 45) save.seasonPhase = 'pre_season';
  else if (window.open && day > 150) save.seasonPhase = 'winter_window';
  else if (day > 300) save.seasonPhase = 'run_in';
  else save.seasonPhase = 'league';

  // ---- player daily tick ----
  const p = save.player;
  let playerGoals = 0;
  if (p) {
    // injury recovery
    if (p.injury) {
      p.injury.daysRemaining -= 1;
      if (p.injury.daysRemaining <= 0) {
        lines.push(`${p.profile.name} has recovered from ${p.injury.type}.`);
        p.injury = undefined;
      }
    }
    // fitness recovery
    if (!p.injury) p.fitness = clamp(p.fitness + (p.fitness < 80 ? 3 : 1), 0, 100);
    // training: fills the XP bar (~100 XP/day => ~10 days per ability point); no direct point
    if (!p.injury) {
      const tr = trainingTick(p as any, seed.progression, rng);
      if (tr.points > 0) lines.push(`Training paid off: XP bar filled — +${tr.points} ability point(s).`);
      // skill training progress
      const avail = seed.skills.filter((s) => s.positions.includes(p.profile.position as any));
      const focus = pickDailySkillFocus(p.skills, avail, rng);
      if (focus) {
        const res = trainSkillDaily(p.skills, focus.id, 6, p.profile.position as any, focus);
        if (res.leveledUp) lines.push(`Skill up: ${focus.name} reached level ${res.newLevel}!`);
      }
    }
    // academy: youth development + first-team call-up at 17 (when the ability is there)
    if (save.academy?.active) {
      const wasActive = save.academy.active;
      const promoted = tickAcademy(save, seed, rng);
      if (promoted && wasActive) {
        addNews(save, { category: 'academy', title: `${p.profile.name} promoted to the first team!`, body: `The ${p.profile.age}-year-old academy graduate has been called up by the ${seed.clubs.find((c) => c.id === p.clubId)?.name ?? 'club'} first team.` });
        lines.push(`ACADEMY: ${p.profile.name} has been promoted to the first team!`);
        stopTriggers.push({ id: uid('ST'), day, kind: 'promotion', title: 'First-team call-up!', body: `${p.profile.name} has impressed the coaches and is promoted from the U19 academy to the first team. A first-team contract has been signed.` });
      }
    }
    // class tier follows the overall rating (news on a step up)
    const cls = refreshCareerClass(save, seed);
    if (cls.changed && cls.before) {
      addNews(save, { category: 'media', title: `${p.profile.name} is now ${cls.cls}!`, body: `A strong run of form lifts the ${p.profile.age}-year-old into the ${cls.cls} bracket.` });
      lines.push(`CLASS UP: ${p.profile.name} is now ${cls.cls}.`);
    }
  }

  // ---- injury countdown for NPCs ----
  for (const inj of save.injuries) {
    if (inj.playerId === 'CAREER') continue;
    inj.daysRemaining -= 1;
    if (inj.daysRemaining <= 0) {
      const n = save.npc[inj.playerId];
      if (n) n.injury = undefined;
    }
  }
  save.injuries = save.injuries.filter((i) => i.daysRemaining > 0 || i.playerId === 'CAREER');

  // ---- club finances daily tick ----
  if (save.finance && save.manager) {
    const club = seed.clubs.find((c) => c.id === save.manager!.clubId) ?? (save.customClub && save.customClub.id === save.manager.clubId ? save.customClub : undefined);
    if (club) {
      const wage = dailyWageCostM(save.finance);
      const cost = dailyRunningCostM(club, save.finance);
      // v5: sponsor, live TV and market income accrue daily
      const inc = dailyCommercialIncomeM(save.finance, club);
      save.finance.balanceM = round1(save.finance.balanceM - wage - cost + inc.sponsorM + inc.tvLiveM + inc.marketM);
      save.finance.sponsorRevenueM = round1((save.finance.sponsorRevenueM ?? 0) + inc.sponsorM);
      save.finance.tvLiveRevenueM = round1((save.finance.tvLiveRevenueM ?? 0) + inc.tvLiveM);
      save.finance.marketRevenueM = round1((save.finance.marketRevenueM ?? 0) + inc.marketM);
    }
  }

  // ---- NPC daily tick (light): form drift + injury recovery ----
  if (day % 7 === 0) {
    const ids = Object.keys(save.npc);
    const sampleN = 40;
    for (let i = 0; i < sampleN; i++) {
      const n = save.npc[ids[rng.int(0, ids.length - 1)]];
      if (!n || n.injury) continue;
      n.form = round1(clamp(n.form + rng.float(-0.25, 0.25), 4, 10));
    }
  }

  // ---- transfer window logic ----
  const openOffers = save.transfers.filter((t) => t.status === 'pending');
  if (openOffers.length) {
    const expired = expireOffers(save);
    for (const o of expired) lines.push(`Offer for ${save.npc[o.playerId]?.name ?? 'player'} expired.`);
  }
  if (window.open && save.manager) {
    // AI incoming bids for my players (chance)
    if (rng.chance(0.012) && save.mode !== 'career') {
      const mySquad = Object.values(save.npc).filter((n) => n.clubId === save.manager!.clubId && n.rating >= 72 && n.age <= 30);
      if (mySquad.length) {
        const target = rng.pick(mySquad);
        const offer = buildOutgoingOffer(save, seed, target, save.manager.clubId, rng);
        save.transfers.unshift(offer);
        lines.push(`Transfer bid: ${seed.clubs.find((c) => c.id === offer.toClubId)?.name} offer £${offer.feeM}m for ${target.name}.`);
        stopTriggers.push({ id: uid('ST'), day, kind: 'transfer_offer', title: 'Formal transfer bid received', body: `${seed.clubs.find((c) => c.id === offer.toClubId)?.name} bid £${offer.feeM}m for ${target.name}.`, refId: offer.id });
      }
    }
    // AI-to-AI transfer rumour/activity
    if (rng.chance(0.05) && save.mode !== 'career') {
      const tr = simulateAiTransferSafe(save, seed, rng);
      if (tr) lines.push(`Transfer: ${tr.player.name} joined ${seed.clubs.find((c) => c.id === tr.to)?.name} for £${tr.feeM}m.`);
    }
  }
  if (isWindowDeadline(day)) {
    lines.push(`${window.label} closes today.`);
    stopTriggers.push({ id: uid('ST'), day, kind: 'window', title: `${window.label} deadline day`, body: 'The transfer window slams shut at midnight.' });
  }
  if (day === 1 || day === 185) lines.push(`${window.label} is open.`);

  // ---- NPC weekly growth checkpoint (spec §3) ----
  if (day % 30 === 0) {
    const young = Object.values(save.npc).filter((n) => n.age <= 21 && !n.injury && !n.awaySquad);
    for (let i = 0; i < 6 && young.length; i++) {
      const n = young[rng.int(0, young.length - 1)];
      if (n.rating < n.potential && rng.chance(0.5)) {
        n.rating = clamp(n.rating + 1, 40, 99);
        n.valueM = playerValueM(n.rating, n.age, n.potential);
      }
    }
  }

  // ---- career offers: expire stale ones, agent activity ----
  if (save.player) {
    const exp = expireCareerOffers(save);
    for (const o of exp) lines.push(`Transfer offer expired: ${seed.clubs.find((c) => c.id === o.toClubId)?.name ?? 'Club'}.`);
    if (save.agent) {
      // the agent works the phones: strong form => an offer can arrive mid-season
      if (!save.academy?.active && day >= 60 && day <= 300 && day % 14 === 0) {
        const gen = generateCareerOffers(save, seed, rng, day >= 150 && day <= 200 ? 'mid_season' : 'agent');
        for (const o of gen) {
          const buyer = seed.clubs.find((c) => c.id === o.toClubId)?.name ?? 'Club';
          lines.push(`AGENT OFFER: ${buyer} bid £${o.feeM}m for ${save.player.profile.name} (£${o.wageK}k/wk).`);
          stopTriggers.push({ id: uid('ST'), day, kind: 'agent_offer', title: `Agent offer: ${buyer}`, body: `${buyer} want ${save.player.profile.name} — £${o.feeM}m fee, £${o.wageK}k/week for ${o.lengthYears} years.`, refId: o.id });
        }
      }
      // agent asks for a renegotiation when the player's value has outgrown his contract
      if (maybeAgentRenewalRequest(save, seed, rng)) {
        const rq = save.agent.renewalRequest!;
        lines.push(`AGENT: ${save.agent.agentId ? 'Your agent' : 'The agent'} requests new terms — £${rq.wageK}k/wk.`);
        stopTriggers.push({ id: uid('ST'), day, kind: 'contract', title: 'Renegotiation requested', body: rq.reason, refId: 'renewal' });
      }
      if (day % 60 === 0) refreshAgentForCareer(save, seed, rng);
    }
  }

  // ---- social + news daily ----
  const soc = dailySocial(save, rng);
  if (soc.posts.length && rng.chance(0.3)) lines.push(`Social: "${soc.posts[0].text}" — ${soc.posts[0].author}`);
  if (soc.followerGain > 0) lines.push(`Followers +${soc.followerGain.toLocaleString()} (total ${p!.followers.toLocaleString()}).`);
  const hl = dailyHeadline(save, rng);
  if (hl) { save.news.unshift(hl); lines.push(`News: ${hl.title}`); }

  // ---- match day ----
  const myClubId = save.manager?.clubId ?? save.player?.clubId ?? '';
  let matchSummary: DayOutcome['matchSummary'];
  const todays = save.fixtures.filter((f) => f.day === day && !f.played);
  if (todays.length) {
    const outcome = simulateMatchday(save, seed, rng);
    if (outcome.managed) {
      const m = outcome.managed;
      const isHome = m.homeId === myClubId;
      const oppId = isHome ? m.awayId : m.homeId;
      const opp = seed.clubs.find((c) => c.id === oppId)?.name ?? 'Opponent';
      const gf = isHome ? m.homeGoals : m.awayGoals; const ga = isHome ? m.awayGoals : m.homeGoals;
      const res: 'W' | 'D' | 'L' = m.homePens !== undefined ? ((isHome ? (m.homePens ?? 0) > (m.awayPens ?? 0) : (m.awayPens ?? 0) > (m.homePens ?? 0)) ? 'W' : 'L') : gf > ga ? 'W' : gf === ga ? 'D' : 'L';
      const comp = save.competitions.find((c) => c.id === m.competitionId);
      matchSummary = { opponent: opp, gf, ga, result: res, comp: comp?.name ?? m.competitionId, pens: m.homePens !== undefined ? `${m.homePens}-${m.awayPens}` : undefined };
      playerGoals = m.playerGoals ?? 0;
      lines.push(`MATCH: ${isHome ? 'vs' : '@'} ${opp} — ${gf}-${ga} (${res})${matchSummary.pens ? ` pens ${matchSummary.pens}` : ''}${m.playerGoals ? ` | ${save.player?.profile.name}: ${m.playerGoals} goal(s)` : ''}`);
      // agent standing grows with strong performances (career modes)
      if (save.player && save.agent && !save.academy?.active) {
        bumpAgentStanding(save, Math.max(0, Math.round((m.playerRating ?? 6.5) >= 7.5 ? 3 : (m.playerRating ?? 6.5) >= 6.8 ? 1 : 0) + (m.playerGoals ?? 0) * 2 + (m.playerAssists ?? 0)));
      }
      if (outcome.playerInjured && save.player?.injury) lines.push(`INJURY: ${save.player.profile.name} — ${save.player.injury.type} (${save.player.injury.daysRemaining} days).`);
      stopTriggers.push({ id: uid('ST'), day, kind: 'match_day', title: `Match day: ${isHome ? 'vs' : '@'} ${opp}`, body: `${gf}-${ga} ${m.narrative}`, refId: m.fixtureId });
      stopTriggers.push(...outcome.stopTriggers);
      // interview trigger -> create pending interview
      const intTrigger = stopTriggers.find((t) => t.kind === 'interview');
      if (intTrigger) save.pendingInterview = makeInterview(day, rng);
    } else {
      lines.push(`${todays.length} fixture(s) played across Europe.`);
    }
    // league completion check for my league
    const myLeague = seed.clubs.find((c) => c.id === myClubId)?.leagueId ?? 'PL';
    const comp = save.competitions.find((c) => c.id === myLeague);
    if (comp && comp.fixtures.length && comp.fixtures.every((f) => f.played) && day >= 300) {
      // all league fixtures done -> season can end
    }
  }

  // ---- season end (day >= 365 or all my league fixtures played) ----
  let seasonEnded = false;
  let seasonReport: SeasonEndReport | undefined;
  const myLeague = seed.clubs.find((c) => c.id === myClubId)?.leagueId ?? 'PL';
  const myComp = save.competitions.find((c) => c.id === myLeague);
  const leagueDone = !!myComp && myComp.fixtures.length > 0 && myComp.fixtures.every((f) => f.played);
  if (day >= SEASON_DAYS || (leagueDone && day >= 320)) {
    seasonEnded = true;
    seasonReport = endSeason(save, seed, rng);
    lines.push(`SEASON ${seasonReport.season}-${String((seasonReport.season + 1) % 100).padStart(2, '0')} COMPLETE: finished ${seasonReport.leaguePosition}${seasonReport.trophies.length ? `, trophies: ${seasonReport.trophies.join(', ')}` : ''}.`);
    stopTriggers.push({ id: uid('ST'), day: 0, kind: 'season_end', title: `Season ${seasonReport.season}-${String((seasonReport.season + 1) % 100).padStart(2, '0')} complete`, body: seasonReport.headlines.join(' ') || 'A new season begins.' });
  }

  // log single-day entry when nothing dramatic happened (compact)
  const label = `Day ${day} — ${fmtDateShort(date)}`;
  pushLog(save, { day, kind: 'day', label, lines: lines.length ? lines : ['Quiet day. Training and recovery completed.'] });
  for (const t of stopTriggers) save.stopTriggers.push(t);
  return { date, lines, stopTriggers, seasonEnded, seasonReport, playerGoals, matchSummary };
}

function simulateAiTransferSafe(save: GameSave, seed: SeedData, rng: RNG): { player: NpcState; to: string; feeM: number } | null {
  return simulateAiTransfer(save, seed, rng, save.manager?.clubId ?? '');
}

export interface RunOptions {
  /** stop on the next match day of the managed club (default true) */
  stopOnMatchDay?: boolean;
  /** stop on transfer offer/interview/major injury/window/season end (default true) */
  autoStop?: boolean;
  /** play the match day itself and stop after it (used by skip-to-match-day) */
  playMatchDay?: boolean;
}

/** Run up to `maxDays` days with auto-stop triggers. Returns what happened. */
export function runDays(save: GameSave, seed: SeedData, maxDays: number, rng: RNG, opts: RunOptions = {}): RunDaysResult {
  const stopOnMatchDay = opts.stopOnMatchDay ?? true;
  const autoStop = opts.autoStop ?? true;
  const myClubId = save.manager?.clubId ?? save.player?.clubId ?? '';
  const entries: SkipLogEntry[] = [];
  const stopTriggers: StopTrigger[] = [];
  const matches: { day: number; label: string }[] = [];
  let daysSimulated = 0;
  let seasonEnded = false;
  let seasonReport: SeasonEndReport | undefined;
  let lastDay: DayOutcome | undefined;
  let batchLines: string[] = [];
  const startDay = save.dayIndex;

  for (let i = 0; i < maxDays; i++) {
    // pre-check: is the next day a match day for my club? (auto-stop BEFORE simulating it, so the user can prepare)
    if (stopOnMatchDay && autoStop) {
      const fx = fixturesOnDay(save.fixtures, save.dayIndex + 1, myClubId);
      if (fx.length) {
        // if we've simulated at least one day in this batch, stop before the match day;
        // if the match is the immediate next day, simulate it and stop afterwards (skip-to-match plays it).
        if (daysSimulated > 0 && !opts.playMatchDay) {
          stopTriggers.push({ id: uid('ST'), day: save.dayIndex + 1, kind: 'match_day', title: 'Match day tomorrow', body: `Next match: ${fx[0].homeId === myClubId ? 'vs' : '@'} ${seed.clubs.find((c) => c.id === (fx[0].homeId === myClubId ? fx[0].awayId : fx[0].homeId))?.name ?? 'Opponent'}.`, refId: fx[0].id });
          break;
        }
      }
    }
    const out = tickDay(save, seed, rng);
    daysSimulated++;
    lastDay = out;
    batchLines.push(...out.lines.map((l) => `[${fmtDateShort(out.date)}] ${l}`));
    if (out.matchSummary) matches.push({ day: save.dayIndex, label: `${out.matchSummary.result} ${out.matchSummary.gf}-${out.matchSummary.ga} vs ${out.matchSummary.opponent} (${out.matchSummary.comp})` });
    const hardStop = out.stopTriggers.find((t) => t.kind === 'interview' || t.kind === 'major_injury' || t.kind === 'transfer_offer' || t.kind === 'window' || t.kind === 'contract' || t.kind === 'agent_offer' || t.kind === 'promotion');
    if (out.matchSummary && autoStop) {
      stopTriggers.push(...out.stopTriggers);
      break;
    }
    if (hardStop && autoStop) {
      stopTriggers.push(...out.stopTriggers);
      break;
    }
    if (out.seasonEnded) {
      seasonEnded = true; seasonReport = out.seasonReport;
      stopTriggers.push(...out.stopTriggers.filter((t) => t.kind === 'season_end'));
      break;
    }
  }
  if (daysSimulated > 0) {
    const endDay = save.dayIndex;
    const label = daysSimulated === 1 ? `Skipped 1 day → ${fmtDateShort(save.currentDate)}` : `Skipped ${daysSimulated} days (${fmtDateShort(dateToIso(dayIndexToDate(save.season, startDay)))} → ${fmtDateShort(save.currentDate)})`;
    pushLog(save, { day: endDay, kind: daysSimulated === 1 ? 'day' : 'batch', label, lines: batchLines.length > 14 ? [...batchLines.slice(0, 12), `… ${batchLines.length - 12} more lines`] : batchLines });
  }
  if (stopTriggers.length) pushLog(save, { day: save.dayIndex, kind: 'stop', label: `Auto-stop: ${stopTriggers[0].title}`, lines: stopTriggers.map((t) => t.body) });
  return { daysSimulated, entries, stopTriggers, seasonEnded, seasonReport, lastDay, matches };
}

/** Skip forward until the next match day (plays it if it is the immediate next day). */
export function skipToMatchDay(save: GameSave, seed: SeedData, rng: RNG): RunDaysResult {
  const myClubId = save.manager?.clubId ?? save.player?.clubId ?? '';
  const next = nextFixtureDay(save.fixtures, save.dayIndex, myClubId);
  if (next === null) {
    // no more league fixtures: roll to season end
    return runDays(save, seed, Math.max(1, SEASON_DAYS - save.dayIndex + 2), rng, { stopOnMatchDay: false, autoStop: false });
  }
  const delta = Math.max(1, next - save.dayIndex);
  // When the match day is the immediate next day, the first iteration simulates it and the
  // loop stops on `out.matchSummary`; otherwise stopOnMatchDay halts the batch just before it.
  return runDays(save, seed, delta, rng, { stopOnMatchDay: true, autoStop: true, playMatchDay: true });
}

export function skipWeek(save: GameSave, seed: SeedData, rng: RNG): RunDaysResult {
  return runDays(save, seed, 7, rng, { stopOnMatchDay: true, autoStop: true });
}

export function skipMonth(save: GameSave, seed: SeedData, rng: RNG): RunDaysResult {
  return runDays(save, seed, 30, rng, { stopOnMatchDay: true, autoStop: true });
}

export function skipToSeasonEnd(save: GameSave, seed: SeedData, rng: RNG): RunDaysResult {
  const remaining = Math.max(1, SEASON_DAYS - save.dayIndex);
  return runDays(save, seed, remaining + 2, rng, { stopOnMatchDay: false, autoStop: false });
}

/** Simulate a single day explicitly (Next Day +1) with auto-stop triggers reported. */
export function nextDay(save: GameSave, seed: SeedData, rng: RNG): RunDaysResult {
  return runDays(save, seed, 1, rng, { stopOnMatchDay: false, autoStop: false });
}
