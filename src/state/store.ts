/* ============================================================================
 * Game store (zustand) - single source of truth for the UI.
 *   - Wraps the pure engines (core/*) with persistence:
 *       local: localStorage write-through (always)
 *       cloud: Firestore saves/<id> + dayLogs (debounced) when Firebase is configured
 *   - Every action mutates `save` immutably (clone -> engine -> set) and bumps
 *     `updatedAt` so React re-renders and the cloud sync picks it up.
 * ========================================================================== */
import { create } from 'zustand';
import type {
  AbilityKey, ClubDef, GameMode, GameSave, NpcState, PlayerProfile, Position, SaveSlotSummary, SeedData,
  SeasonHistory, StopTrigger, TransferOffer, FormationId, SkipLogEntry,
} from '../core/types';
import { getSeed, seedForSave } from '../core/seed';
import { RNG, uid, round1, dateToIso, dayIndexToDate } from '../core/util';
import { createSave, allocateFor, type NewGameOptions } from '../core/newGame';
import { nextDay, skipToMatchDay, skipWeek, skipMonth, skipToSeasonEnd, type RunDaysResult } from '../core/daySkip';
import { applyAbilityPoint, calcOverall, playerValueM, tsToAbilityPoints, TS_PER_ABILITY_POINT, goalInvolvementChance, classNameForRating } from '../core/abilities';
import { upgradeSkillWithToken, tsTokenUpgradeCost, SKILL_MAX_LEVEL } from '../core/skills';
import { acceptIncomingOffer, acceptOutgoingOffer, counterOffer, buildIncomingOffer, renewContract, expiringContracts } from '../core/transfers';
import { applyInterview } from '../core/media';
import { buildAutoLineup, repairLineup, swapLineup, roleAffinity, type LineupCandidate } from '../core/lineup';
import { refreshFinance } from '../core/matchday';
import { coachBonusMult, dealOffersFor, signDeal, stadiumCapacityAt, stadiumUpgradeCostM } from '../core/economy';
import { COACH_DEFS } from '../core/constants';
import { promoteYouth } from '../core/season';
import { acceptCareerOffer, careerClass, careerOverall, rejectCareerOffer, renewCareerContract, renewalTermsFor, refreshCareerClass } from '../core/career';
import { FORMATIONS } from '../core/constants';
import {
  initFirebase, ensureAuth, getCurrentUser, cloudUpsertSave, cloudDeleteSave, cloudListSaves, cloudGetSave, cloudSyncDayLogs,
  signInWithGoogle, signInWithEmail, signUpWithEmail, signOutUser, getFirebaseStatus, type FirebaseStatus, type AuthUser,
} from '../firebase/client';
import {
  loadLocalSaves, saveLocalSave, deleteLocalSave, getActiveSaveId, setActiveSaveId, summarizeSave,
} from './storage';

export type SkipKind = 'nextDay' | 'toMatch' | 'week' | 'month' | 'seasonEnd';

export interface Toast { id: string; text: string; tone: 'info' | 'good' | 'bad' }

export interface GameStore {
  seed: SeedData;
  save: GameSave | null;
  status: FirebaseStatus;
  user: AuthUser | null;
  ready: boolean;
  saving: boolean;
  lastSavedAt: string | null;
  slots: SaveSlotSummary[];
  toasts: Toast[];
  /** result of the latest skip (for the dashboard summary strip) */
  lastRun: RunDaysResult | null;
  /** modal state for stop triggers */
  activeTrigger: StopTrigger | null;
  /** UI language (mirrors save.settings.language when a save exists) */
  language: 'en' | 'my';

  init: () => Promise<void>;
  refreshSlots: () => Promise<void>;
  newGame: (opts: Omit<NewGameOptions, 'seed' | 'ownerId'> & { ownerId?: string }) => Promise<GameSave>;
  loadSave: (id: string) => Promise<boolean>;
  deleteSave: (id: string) => Promise<void>;
  exitToMenu: () => void;
  persist: (immediate?: boolean) => void;

  skip: (kind: SkipKind) => RunDaysResult | null;
  setTrigger: (t: StopTrigger | null) => void;
  dismissTrigger: () => void;

  answerInterview: (choice: 'humble' | 'bold' | 'strategic') => string;
  spendAbilityPoint: (key: AbilityKey) => string;
  upgradeSkill: (skillId: string) => string;
  buyTsPackage: (packageId: string) => string;
  /** Convert TS tokens into ability points (10 TS = 1 ability point). */
  convertTsToPoints: (times?: number) => string;

  /* ---- career: agent offers + contract renegotiation ---- */
  acceptCareerOfferAction: (offerId: string) => string;
  rejectCareerOfferAction: (offerId: string) => string;
  renewCareer: (terms: { wageK: number; lengthYears: number; goalBonusK: number; releaseClauseM: number; signingFeeK: number }) => string;
  answerRenewalRequest: (accept: boolean) => string;

  makeOffer: (playerId: string) => string;
  acceptOffer: (offerId: string) => string;
  rejectOffer: (offerId: string) => string;
  counterOfferAction: (offerId: string) => string;
  renew: (playerId: string, wageK: number, lengthYears: number, goalBonusK: number, releaseClauseM: number) => string;
  promoteYouthAction: () => string;

  /* ---- v5: sponsorship / TV deals, coach market, stadium upgrades ---- */
  /** sign a sponsor or live TV deal offer (offerId from dealOffersFor) */
  signDealAction: (offerId: string) => string;
  /** hire a head coach from the coach market (or dismiss with null) */
  hireCoach: (coachId: string | null) => string;
  /** upgrade the stadium to the next level (costs from the club balance) */
  upgradeStadium: () => string;

  setFormation: (f: FormationId) => void;
  setLineup: (lineup: string[]) => void;
  swapLineupSlots: (i: number, j: number) => void;
  autoLineup: () => void;
  setTactics: (t: Partial<NonNullable<GameSave['manager']>['tactics']>) => void;

  setLanguage: (lang: 'en' | 'my') => void;
  setAutoStop: (v: boolean) => void;

  toast: (text: string, tone?: Toast['tone']) => void;
  dropToast: (id: string) => void;

  signInGoogle: () => Promise<string>;
  signInEmail: (email: string, password: string) => Promise<string>;
  signUpEmail: (email: string, password: string) => Promise<string>;
  signOut: () => Promise<void>;
}

const clone = <T,>(v: T): T => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
const isCloud = () => getFirebaseStatus().mode === 'firebase';

function rngFor(save: GameSave, salt = ''): RNG {
  return new RNG((save.dayIndex + 1) * 7919 + save.season * 104729 + save.id.length * 31 + salt.length * 17 + hash(salt));
}
function hash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSave: GameSave | null = null;

function writeLocal(save: GameSave) {
  saveLocalSave(save);
  setActiveSaveId(save.id);
}

async function writeCloud(save: GameSave, logEntries?: SkipLogEntry[]) {
  if (!isCloud()) return false;
  const user = getCurrentUser();
  if (!user) return false;
  const ok = await cloudUpsertSave(user.uid, save);
  if (ok && logEntries?.length) {
    // only the entries created by this action (last N of the log)
    void cloudSyncDayLogs(user.uid, save.id, logEntries.slice(0, 12));
  }
  return ok;
}

export const useGameStore = create<GameStore>((set, get) => {
  /** clone the save, apply `fn`, store it, schedule persistence. */
  function mutate<T>(fn: (draft: GameSave) => T, opts?: { logEntries?: SkipLogEntry[]; immediate?: boolean }): T {
    const cur = get().save;
    if (!cur) throw new Error('No active save');
    const draft = clone(cur);
    const out = fn(draft);
    draft.updatedAt = new Date().toISOString();
    set({ save: draft });
    get().persist(opts?.immediate);
    return out;
  }

  const initialSave = (() => { try { const id = getActiveSaveId(); const l = loadLocalSaves(); return id && l[id] ? l[id] : null; } catch { return null; } })();
  return {
    seed: getSeed(),
    save: initialSave,
    status: { configured: false, mode: 'local', reason: 'not initialised' },
    user: null,
    ready: false,
    saving: false,
    lastSavedAt: null,
    slots: [],
    toasts: [],
    lastRun: null,
    activeTrigger: null,
    language: 'en',

    init: async () => {
      const status = await initFirebase();
      let user: AuthUser | null = null;
      if (status.configured) user = await ensureAuth();
      set({ status, user });
      await get().refreshSlots();
      // restore last active save from local cache
      const activeId = getActiveSaveId();
      const local = loadLocalSaves();
      if (activeId && local[activeId]) {
        set({ save: local[activeId], language: local[activeId].settings?.language ?? 'en' });
      }
      set({ ready: true });
      // in cloud mode, try pulling the freshest copy of the active save
      if (activeId && status.configured && user) {
        try {
          const cloud = (await cloudGetSave(activeId)) as GameSave | null;
          const cur = get().save;
          if (cloud && (!cur || (cloud.updatedAt ?? '') > (cur.updatedAt ?? ''))) {
            set({ save: cloud, language: cloud.settings?.language ?? 'en' });
            saveLocalSave(cloud);
          }
        } catch { /* offline: local copy stays */ }
      }
    },

    refreshSlots: async () => {
      const local = loadLocalSaves();
      const map = new Map<string, SaveSlotSummary>();
      for (const s of Object.values(local)) {
        map.set(s.id, summarizeSave(s, clubNameOf(get().seed, s)));
      }
      const user = getCurrentUser();
      if (isCloud() && user) {
        const cloud = await cloudListSaves(user.uid);
        for (const s of cloud as GameSave[]) {
          const prev = map.get(s.id);
          if (!prev || (s.updatedAt ?? '') > (prev.updatedAt ?? '')) map.set(s.id, summarizeSave(s, clubNameOf(get().seed, s)));
        }
      }
      const slots = [...map.values()].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
      set({ slots });
    },

    newGame: async (opts) => {
      const seed = get().seed;
      const ownerId = opts.ownerId ?? get().user?.uid ?? 'local-player';
      const save = createSave({ ...opts, seed, ownerId });
      save.settings.language = get().language;
      // make sure career-club custom club is reflected for the UI
      set({ save, lastRun: null, activeTrigger: null, language: save.settings.language });
      writeLocal(save);
      if (isCloud() && get().user) await writeCloud(save);
      await get().refreshSlots();
      return save;
    },

    loadSave: async (id) => {
      const local = loadLocalSaves()[id];
      let save: GameSave | null = local ?? null;
      const user = getCurrentUser();
      if (isCloud() && user) {
        const cloud = await cloudListSaves(user.uid).then((list) => (list as GameSave[]).find((s) => s.id === id));
        if (cloud && (!save || (cloud.updatedAt ?? '') > (save.updatedAt ?? ''))) save = cloud;
      }
      if (!save) { get().toast('Save not found.', 'bad'); return false; }
      set({ save, lastRun: null, activeTrigger: null, language: save.settings?.language ?? 'en' });
      writeLocal(save);
      return true;
    },

    deleteSave: async (id) => {
      deleteLocalSave(id);
      if (isCloud()) await cloudDeleteSave(id);
      if (get().save?.id === id) { set({ save: null, lastRun: null, activeTrigger: null }); setActiveSaveId(null); }
      await get().refreshSlots();
    },

    exitToMenu: () => { set({ save: null, lastRun: null, activeTrigger: null }); setActiveSaveId(null); },

    persist: (immediate = false) => {
      const save = get().save;
      if (!save) return;
      writeLocal(save);
      pendingSave = save;
      set({ saving: true });
      if (saveTimer) clearTimeout(saveTimer);
      const flush = async () => {
        const s = pendingSave;
        pendingSave = null;
        if (!s) return;
        const ok = await writeCloud(s);
        set({ saving: false, lastSavedAt: ok ? new Date().toISOString() : new Date().toISOString() });
      };
      if (immediate) { void flush(); }
      else { saveTimer = setTimeout(() => { void flush(); }, 900); }
    },

    skip: (kind) => {
      const cur = get().save;
      if (!cur) return null;
      const seed = seedForSave(cur);
      const draft = clone(cur);
      const rng = rngFor(draft, kind + draft.dayIndex);
      let res: RunDaysResult;
      if (kind === 'nextDay') res = nextDay(draft, seed, rng);
      else if (kind === 'toMatch') res = skipToMatchDay(draft, seed, rng);
      else if (kind === 'week') res = skipWeek(draft, seed, rng);
      else if (kind === 'month') res = skipMonth(draft, seed, rng);
      else res = skipToSeasonEnd(draft, seed, rng);
      draft.updatedAt = new Date().toISOString();
      // pop the first hard stop trigger for the modal (career offers get their own modal)
      const priority: Record<string, number> = { agent_offer: 0, career_offer: 0, promotion: 1, transfer_offer: 1, contract: 2, major_injury: 2, interview: 3, window: 4, new_debut: 4, match_day: 5, season_end: 6 };
      const sorted = [...res.stopTriggers].sort((a, b) => (priority[a.kind] ?? 9) - (priority[b.kind] ?? 9));
      // the NEW DEBUT trigger lives on the save across season rollover; show it once the season-end modal is closed
      const hasDebut = draft.stopTriggers.some((t) => t.kind === 'new_debut');
      const hard = sorted.find((t) => t.kind !== 'season_end' && t.kind !== 'match_day' && t.kind !== 'new_debut') ?? (sorted.some((t) => t.kind === 'season_end') ? sorted.find((t) => t.kind === 'season_end')! : hasDebut ? draft.stopTriggers.find((t) => t.kind === 'new_debut')! : sorted[0]) ?? null;
      set({ save: draft, lastRun: res, activeTrigger: hard, language: draft.settings?.language ?? 'en' });
      get().persist(kind === 'toMatch' || kind === 'nextDay' || res.stopTriggers.length > 0);
      return res;
    },

    setTrigger: (t) => {
      // opening a trigger consumes it from the save's queue (NEW DEBUT / season-end stay until opened once)
      if (t && get().save) {
        const draft = clone(get().save!);
        draft.stopTriggers = draft.stopTriggers.filter((x) => x.id !== t.id);
        set({ save: draft, activeTrigger: t });
        get().persist();
      } else set({ activeTrigger: t });
    },
    dismissTrigger: () => {
      const cur = get().save;
      const t = get().activeTrigger;
      if (cur && t) {
        // season_end trigger stays until the next season begins (already reset) -> just clear
        const draft = clone(cur);
        draft.stopTriggers = draft.stopTriggers.filter((x) => x.id !== t.id);
        // after the season-end report, surface a pending NEW DEBUT trigger (players who debuted this season)
        const nextDebut = t.kind === 'season_end' ? draft.stopTriggers.find((x) => x.kind === 'new_debut') : undefined;
        if (nextDebut) draft.stopTriggers = draft.stopTriggers.filter((x) => x.id !== nextDebut.id);
        set({ save: draft, activeTrigger: nextDebut ?? null });
        get().persist();
      } else set({ activeTrigger: null });
    },

    answerInterview: (choice) => {
      const seed = get().seed;
      return mutate((d) => {
        const it = d.pendingInterview;
        if (!it) return 'No pending interview.';
        const rng = rngFor(d, 'interview' + it.id);
        const text = applyInterview(d, it, choice, rng);
        it.resolved = true;
        d.interviews.unshift(it);
        d.pendingInterview = undefined;
        d.stopTriggers = d.stopTriggers.filter((t) => t.kind !== 'interview');
        return text;
      }, { immediate: true });
    },

    spendAbilityPoint: (key) => {
      return mutate((d) => {
        const p = d.player;
        if (!p) return 'No career player in this mode.';
        if (p.abilityState.availableAbilityPoints <= 0) return 'No ability points available. Train or play matches to earn more.';
        const before = calcOverall(p.abilities, p.profile.position);
        p.abilities = applyAbilityPoint(p.abilities, key, 1);
        p.abilityState.availableAbilityPoints -= 1;
        const after = calcOverall(p.abilities, p.profile.position);
        p.valueM = playerValueM(after, p.profile.age, Math.max(after, p.valueM ? Math.min(99, after + 12) : after));
        return after > before ? `Overall up to ${after}!` : `+1 ${key.replace(/_/g, ' ')}.`;
      }, { immediate: true });
    },

    upgradeSkill: (skillId) => {
      return mutate((d) => {
        const p = d.player;
        if (!p) return 'No career player in this mode.';
        const def = get().seed.skills.find((s) => s.id === skillId);
        if (!def || !def.positions.includes(p.profile.position as Position)) return 'Skill not available for your position.';
        const res = upgradeSkillWithToken(p.skills, skillId, d.tsTokens);
        if (!res.ok) return res.message;
        d.tsTokens = res.tokensLeft;
        return `${def.name} upgraded to level ${res.newLevel}!`;
      }, { immediate: true });
    },

    buyTsPackage: (packageId) => {
      return mutate((d) => {
        const pkg = get().seed.tsShop.find((p) => p.packageId === packageId);
        if (!pkg) return 'Unknown package.';
        const total = pkg.tsTokens + (pkg.bonus ?? 0);
        d.tsTokens += total;
        d.tsShopPurchases.unshift({ packageId, day: d.dayIndex, tsTokens: total });
        return `Purchased ${pkg.name}: +${total} TS tokens (demo checkout - no real payment taken).`;
      }, { immediate: true });
    },

    convertTsToPoints: (times = 1) => {
      return mutate((d) => {
        const p = d.player;
        if (!p) return 'No career player in this mode.';
        const want = Math.max(1, Math.floor(times));
        const need = want * TS_PER_ABILITY_POINT;
        if (d.tsTokens < TS_PER_ABILITY_POINT) return `Not enough TS tokens: ${TS_PER_ABILITY_POINT} TS = 1 ability point (you have ${d.tsTokens}).`;
        const useTokens = Math.min(d.tsTokens, need);
        const res = tsToAbilityPoints(useTokens);
        if (res.points <= 0) return `Not enough TS tokens: ${TS_PER_ABILITY_POINT} TS = 1 ability point.`;
        d.tsTokens = d.tsTokens - res.points * TS_PER_ABILITY_POINT;
        p.abilityState.availableAbilityPoints += res.points;
        return `Converted ${res.points * TS_PER_ABILITY_POINT} TS → +${res.points} ability point${res.points > 1 ? 's' : ''}.`;
      }, { immediate: true });
    },

    acceptCareerOfferAction: (offerId) => {
      return mutate((d) => {
        const seed = seedForSave(d);
        const o = (d.careerOffers ?? []).find((x) => x.id === offerId);
        if (!o) return 'Offer not found.';
        if (o.status !== 'pending') return `Offer already ${o.status}.`;
        const rng = rngFor(d, 'careerOffer' + offerId);
        const msg = acceptCareerOffer(d, o, seed, rng);
        if (d.manager) d.manager.lineup = buildAutoLineup(seed, d.manager.formation, d.manager.clubId, d.npc, d.player);
        refreshCareerClass(d, seed);
        return msg;
      }, { immediate: true });
    },

    rejectCareerOfferAction: (offerId) => {
      return mutate((d) => {
        const o = (d.careerOffers ?? []).find((x) => x.id === offerId);
        if (!o) return 'Offer not found.';
        rejectCareerOffer(d, offerId);
        if (d.stopTriggers) d.stopTriggers = d.stopTriggers.filter((t) => !(t.kind === 'agent_offer' && t.refId === offerId) && !(t.kind === 'career_offer' && t.refId === offerId));
        return 'Offer rejected. Your agent will keep working on the next one.';
      }, { immediate: true });
    },

    renewCareer: (terms) => {
      return mutate((d) => {
        const rng = rngFor(d, 'renewCareer' + d.dayIndex);
        const res = renewCareerContract(d, terms, rng);
        return res.message;
      }, { immediate: true });
    },

    answerRenewalRequest: (accept) => {
      return mutate((d) => {
        const a = d.agent;
        if (!a?.renewalRequest) return 'No renewal request pending.';
        if (!accept) {
          a.renewalRequest = undefined;
          return 'Renewal request declined. The agent will try again later.';
        }
        const rq = a.renewalRequest;
        const rng = rngFor(d, 'answerRenewal' + d.dayIndex);
        const res = renewCareerContract(d, { wageK: rq.wageK, lengthYears: rq.lengthYears, goalBonusK: rq.goalBonusK, releaseClauseM: rq.releaseClauseM, signingFeeK: rq.signingFeeK }, rng);
        if (res.ok) refreshFinance(d);
        return res.message;
      }, { immediate: true });
    },

    makeOffer: (playerId) => {
      return mutate((d) => {
        const seed = seedForSave(d);
        if (!d.manager || d.mode === 'career') return 'Transfers are only available in Club and Career Club modes.';
        const target = d.npc[playerId];
        if (!target) return 'Player not found.';
        if (target.clubId === d.manager.clubId) return 'That player is already at your club.';
        const existing = d.transfers.find((t) => t.playerId === playerId && t.direction === 'in' && t.status === 'pending');
        if (existing) return 'You already have a pending offer for this player.';
        const rng = rngFor(d, 'offer' + playerId + d.dayIndex);
        const offer = buildIncomingOffer(d, seed, target, d.manager.clubId, rng);
        d.transfers.unshift(offer);
        return `Offer sent: £${offer.feeM}m for ${target.name} (agent ${seed.agents.find((a) => a.id === offer.agentId)?.name ?? '—'}). Respond in the Transfers tab.`;
      }, { immediate: true });
    },

    acceptOffer: (offerId) => {
      return mutate((d) => {
        const o = d.transfers.find((t) => t.id === offerId);
        if (!o) return 'Offer not found.';
        if (o.status !== 'pending') return `Offer already ${o.status}.`;
        if (o.direction === 'in') {
          const err = acceptIncomingOffer(d, o);
          if (err) return err;
          if (d.manager) {
            d.manager.lineup = buildAutoLineup(seedForSave(d), d.manager.formation, d.manager.clubId, d.npc, d.player);
            refreshFinance(d);
          }
          return `${d.npc[o.playerId]?.name ?? 'Player'} signs for £${o.feeM}m!`;
        }
        const err = acceptOutgoingOffer(d, o);
        if (err) return err;
        if (d.manager) { d.manager.lineup = buildAutoLineup(seedForSave(d), d.manager.formation, d.manager.clubId, d.npc, d.player); refreshFinance(d); }
        return `${d.npc[o.playerId]?.name ?? 'Player'} sold for £${o.feeM}m.`;
      }, { immediate: true });
    },

    rejectOffer: (offerId) => {
      return mutate((d) => {
        const o = d.transfers.find((t) => t.id === offerId);
        if (!o) return 'Offer not found.';
        o.status = 'rejected';
        return 'Offer rejected.';
      }, { immediate: true });
    },

    counterOfferAction: (offerId) => {
      return mutate((d) => {
        const seed = seedForSave(d);
        const o = d.transfers.find((t) => t.id === offerId);
        if (!o) return 'Offer not found.';
        if (o.status !== 'pending') return `Offer already ${o.status}.`;
        const rng = rngFor(d, 'counter' + offerId + d.dayIndex);
        const res = counterOffer(d, o, seed, rng);
        return res.message;
      }, { immediate: true });
    },

    renew: (playerId, wageK, lengthYears, goalBonusK, releaseClauseM) => {
      return mutate((d) => {
        const rng = rngFor(d, 'renew' + playerId + d.dayIndex);
        const res = renewContract(d, playerId, wageK, lengthYears, goalBonusK, releaseClauseM, rng);
        if (res.ok) refreshFinance(d);
        return res.message;
      }, { immediate: true });
    },

    promoteYouthAction: () => {
      return mutate((d) => {
        const seed = seedForSave(d);
        if (!d.manager || d.mode === 'career') return 'Youth academy is only available in club modes.';
        if ((d.manager.youthPromotionCooldown ?? 0) > 0) return `Academy will be ready again in ${d.manager.youthPromotionCooldown} days.`;
        const grads = promoteYouth(d, seed, rngFor(d, 'youth' + d.dayIndex), d.manager.academyLevel);
        if (!grads.length) return 'No academy prospects are ready yet.';
        d.manager.youthPromotionCooldown = 60;
        d.manager.lineup = buildAutoLineup(seed, d.manager.formation, d.manager.clubId, d.npc, d.player);
        return `Promoted from the academy: ${grads.join(', ')}.`;
      }, { immediate: true });
    },

    signDealAction: (offerId) => {
      return mutate((d) => {
        const seed = seedForSave(d);
        const club = myClub(seed, d);
        if (!d.finance || !club) return 'Club finances are only available in club modes.';
        const offers = dealOffersFor(club, club.leagueId, d.season, d.finance.dealSeason === d.season ? 0 : 0);
        const offer = offers.find((o) => o.id === offerId);
        if (!offer) return 'This deal offer has expired.';
        signDeal(d.finance, offer);
        d.finance.dealSeason = d.season;
        return `Signed ${offer.label}: £${offer.valueM.toFixed(1)}m per season (${offer.years}-year deal).`;
      }, { immediate: true });
    },

    hireCoach: (coachId) => {
      return mutate((d) => {
        const seed = seedForSave(d);
        const club = myClub(seed, d);
        if (!d.finance || !d.manager || !club) return 'Coaches can only be hired in club modes.';
        if (!coachId) {
          d.manager.coachId = undefined;
          d.finance.coachId = undefined;
          d.finance.coachSalaryM = 0;
          d.finance.coachRating = 0;
          return 'Head coach dismissed.';
        }
        const coach = COACH_DEFS.find((c) => c.id === coachId);
        if (!coach) return 'Coach not found.';
        // annual salary is charged upfront as a signing fee for the season
        const fee = coach.salaryM;
        if (d.finance.balanceM < fee) return `Not enough funds: ${coach.name} costs £${fee.toFixed(1)}m for the season (balance £${d.finance.balanceM.toFixed(1)}m).`;
        d.finance.balanceM = round1(d.finance.balanceM - fee);
        d.manager.coachId = coach.id;
        d.finance.coachId = coach.id;
        d.finance.coachSalaryM = coach.salaryM;
        d.finance.coachRating = coach.rating;
        return `${coach.name} (rating ${coach.rating}) appointed head coach — team strength bonus +${Math.round((coachBonusMult(coach.rating) - 1) * 100)}%.`;
      }, { immediate: true });
    },

    upgradeStadium: () => {
      return mutate((d) => {
        const seed = seedForSave(d);
        const club = myClub(seed, d);
        if (!d.finance || !club) return 'Stadium upgrades are only available in club modes.';
        const cost = stadiumUpgradeCostM(d.finance.stadiumLevel);
        if (cost === null) return 'The stadium is already at its maximum level.';
        if (d.finance.balanceM < cost) return `Not enough funds: the next stadium level costs £${cost.toFixed(1)}m (balance £${d.finance.balanceM.toFixed(1)}m).`;
        d.finance.balanceM = round1(d.finance.balanceM - cost);
        d.finance.stadiumLevel += 1;
        d.manager!.stadiumInvestmentM = round1((d.manager!.stadiumInvestmentM ?? 0) + cost);
        const cap = stadiumCapacityAt(club, d.finance.stadiumLevel);
        return `Stadium upgraded to level ${d.finance.stadiumLevel} — capacity ${cap.toLocaleString()}, ticket prices +${Math.round((d.finance.stadiumLevel - 1) * 12)}%.`;
      }, { immediate: true });
    },

    setFormation: (f) => {
      mutate((d) => {
        if (!d.manager) return;
        d.manager.formation = f;
        d.manager.lineup = buildAutoLineup(seedForSave(d), f, d.manager.clubId, d.npc, d.player);
      });
    },

    setLineup: (lineup) => {
      mutate((d) => { if (d.manager) d.manager.lineup = lineup; });
    },

    swapLineupSlots: (i, j) => {
      mutate((d) => { if (d.manager) d.manager.lineup = swapLineup(d.manager.lineup, i, j); });
    },

    autoLineup: () => {
      mutate((d) => {
        if (!d.manager) return;
        const f = d.manager.formation;
        const slots = FORMATIONS[f].slots;
        const cands: LineupCandidate[] = Object.values(d.npc).filter((p) => p.clubId === d.manager!.clubId).map((p) => ({ id: p.id, position: p.position, rating: p.rating, injured: !!p.injury }));
        if (d.player && d.player.clubId === d.manager.clubId) cands.push({ id: 'CAREER', position: d.player.profile.position, rating: calcOverall(d.player.abilities, d.player.profile.position), injured: !!d.player.injury, isCareer: true });
        d.manager.lineup = repairLineup(buildAutoLineup(seedForSave(d), f, d.manager.clubId, d.npc, d.player), f, cands).slice(0, slots.length);
      });
    },

    setTactics: (t) => {
      mutate((d) => { if (d.manager) d.manager.tactics = { ...d.manager.tactics, ...t }; });
    },

    setLanguage: (lang) => {
      const cur = get().save;
      if (cur) { mutate((d) => { d.settings.language = lang; }); }
      set({ language: lang });
    },

    setAutoStop: (v) => {
      mutate((d) => { d.settings.autoStop = v; });
    },

    toast: (text, tone = 'info') => {
      const id = uid('T');
      set({ toasts: [...get().toasts.slice(-3), { id, text, tone }] });
      setTimeout(() => get().dropToast(id), 4200);
    },
    dropToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

    signInGoogle: async () => {
      try { const u = await signInWithGoogle(); set({ user: u }); await get().refreshSlots(); return u ? `Signed in as ${u.displayName ?? u.email ?? u.uid}` : 'Sign-in cancelled.'; }
      catch (e: any) { return `Sign-in failed: ${e?.message ?? e}`; }
    },
    signInEmail: async (email, password) => {
      try { const u = await signInWithEmail(email, password); set({ user: u }); await get().refreshSlots(); return u ? `Signed in as ${u.email ?? u.uid}` : 'Sign-in failed.'; }
      catch (e: any) { return `Sign-in failed: ${e?.message ?? e}`; }
    },
    signUpEmail: async (email, password) => {
      try { const u = await signUpWithEmail(email, password); set({ user: u }); await get().refreshSlots(); return u ? `Account created: ${u.email ?? u.uid}` : 'Sign-up failed.'; }
      catch (e: any) { return `Sign-up failed: ${e?.message ?? e}`; }
    },
    signOut: async () => { await signOutUser(); set({ user: null }); await get().refreshSlots(); },
  };
});

export function clubNameOf(seed: SeedData, save: GameSave): string {
  const id = save.manager?.clubId ?? save.player?.clubId ?? '';
  const hit = seed.clubs.find((c) => c.id === id);
  if (hit) return hit.name;
  if (save.customClub && save.customClub.id === id) return save.customClub.name;
  return '—';
}

export function myClubId(save: GameSave): string {
  return save.manager?.clubId ?? save.player?.clubId ?? '';
}

export function myClub(seed: SeedData, save: GameSave): ClubDef | undefined {
  const id = myClubId(save);
  const hit = seed.clubs.find((c) => c.id === id);
  if (hit) return hit;
  // career_club: the custom club lives on the save, not in the shared seed
  return save.customClub && save.customClub.id === id ? save.customClub : undefined;
}

/** Effective seed for a save (seed + the save's custom club when present). */
export function saveSeed(save: GameSave | null | undefined): SeedData {
  return seedForSave(save);
}

/** Career player as a lineup candidate (id 'CAREER'). */
export function careerAsNpc(save: GameSave): NpcState | null {
  const p = save.player;
  if (!p) return null;
  const rating = calcOverall(p.abilities, p.profile.position);
  return {
    id: 'CAREER', name: p.profile.name, age: p.profile.age, position: p.profile.position, clubId: p.clubId, leagueId: p.leagueId,
    rating, potential: Math.min(99, rating + 10), class: '', peakClass: '', declineStartAge: 33, primeStartYear: 2002, primeEndYear: 2012,
    abilities: p.abilities, xp: p.abilityState.xp, xpToNextLevel: p.abilityState.xpToNextLevel, availableAbilityPoints: p.abilityState.availableAbilityPoints,
    form: p.form, morale: p.morale, injury: p.injury, seasonGoals: p.seasonGoals, seasonAssists: p.seasonAssists, careerGoals: p.careerGoals,
    careerAssists: p.careerAssists, seasonApps: p.seasonApps, valueM: p.valueM, wageK: p.contract?.wageK ?? 0, growthModifier: 1,
  };
}

/** Squad list for the managed club: NPCs + career player (if at the club). */
export function squadOf(save: GameSave, clubId: string): NpcState[] {
  const list = Object.values(save.npc).filter((n) => n.clubId === clubId && !n.awaySquad);
  const cp = careerAsNpc(save);
  if (cp && cp.clubId === clubId) list.unshift(cp);
  return list;
}

export { allocateFor, expiringContracts, tsTokenUpgradeCost, SKILL_MAX_LEVEL, roleAffinity };
export type { PlayerProfile, TransferOffer, SeasonHistory, ClubDef };
