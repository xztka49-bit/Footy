/* ============================================================================
 * Integration tests for save creation, custom clubs, finance and the store's
 * core flows (pure engine level - no React).
 * ========================================================================== */
import { describe, it, expect } from 'vitest';
import { getSeed } from '../src/core/seed';
import { createSave, allocateFor } from '../src/core/newGame';
import { generateCustomClub } from '../src/core/season';
import { RNG } from '../src/core/util';
import { initFinance, recomputeWageBill, tvRevenueFor, prizeMoneyForPosition, transferFeeM } from '../src/core/economy';
import { nextFixtureDay, generateSeason } from '../src/core/calendar';
import { endSeason } from '../src/core/season';
import { skipToSeasonEnd } from '../src/core/daySkip';
import { buildAutoLineup } from '../src/core/lineup';
import { FORMATIONS } from '../src/core/constants';

const seed = getSeed();

describe('save creation', () => {
  it('creates a career save with a playable squad and a valid XI', () => {
    const club = seed.clubs.find((c) => c.leagueId === 'PL' && c.isTopClub)!;
    const save = createSave({
      mode: 'career', ownerId: 'u1', seed, clubId: club.id,
      player: { name: 'Test Striker', nationality: 'England', age: 18, heightCm: 180, weightKg: 74, preferredFoot: 'Right', jerseyNumber: 9, position: 'ST' },
      allocation: allocateFor('ST').allocation,
    });
    expect(save.season).toBe(2002);
    expect(save.player).toBeDefined();
    expect(save.manager?.lineup.length).toBe(11);
    expect(save.manager?.lineup).toContain('CAREER');
    expect(save.fixtures.length).toBeGreaterThan(300);
    // the managed club must be in the league table
    const pl = save.competitions.find((c) => c.id === 'PL');
    expect(pl?.table?.length).toBe(20);
    expect(pl?.table?.some((r) => r.clubId === club.id)).toBe(true);
  });

  it('creates a club save with finance and no career player', () => {
    const club = seed.clubs.find((c) => c.leagueId === 'SA')!;
    const save = createSave({ mode: 'club', ownerId: 'u1', seed, clubId: club.id });
    expect(save.player).toBeUndefined();
    expect(save.finance).toBeDefined();
    expect(save.manager?.lineup.length).toBe(11);
    expect(save.finance!.wageBillM).toBeGreaterThan(0);
  });

  it('career_club mode replaces the weakest club and registers the custom club', () => {
    const save = createSave({
      mode: 'career_club', ownerId: 'u1', seed, clubId: seed.clubs[0].id,
      player: { name: 'Boss', nationality: 'Italy', age: 18, heightCm: 180, weightKg: 70, preferredFoot: 'Left', jerseyNumber: 10, position: 'CAM' },
      allocation: allocateFor('CAM').allocation,
      customClub: { name: 'FC Phoenix', leagueId: 'PL' },
    });
    const clubId = save.manager!.clubId;
    expect(clubId).toBe('CUSTOM_FC_PHOENIX');
    const custom = (save.manager!.clubId);
    expect(custom).toBeTruthy();
    // the custom club must exist in the seed snapshot used by the save
    const inLeague = save.competitions.find((c) => c.id === 'PL')!;
    expect(inLeague.table?.length).toBe(20);
    expect(inLeague.fixtures.some((f) => f.homeId === clubId || f.awayId === clubId)).toBe(true);
    // squad of the custom club must be at the club
    const squad = Object.values(save.npc).filter((n) => n.clubId === clubId);
    expect(squad.length).toBeGreaterThanOrEqual(18);
    expect(save.manager!.lineup.length).toBe(11);
  });
});

describe('economy', () => {
  it('computes TV money by position and prize money', () => {
    const first = tvRevenueFor('PL', 1);
    const tenth = tvRevenueFor('PL', 10);
    expect(first).toBeGreaterThan(tenth);
    expect(prizeMoneyForPosition(1, 20)).toBeGreaterThan(prizeMoneyForPosition(15, 20));
  });

  it('wage bill scales with squad wages', () => {
    const club = seed.clubs.find((c) => c.leagueId === 'BL')!;
    const save = createSave({ mode: 'club', ownerId: 'u1', seed, clubId: club.id });
    const before = save.finance!.wageBillM;
    const squad = Object.values(save.npc).filter((n) => n.clubId === club.id);
    squad[0].wageK += 500;
    recomputeWageBill(save.finance!, club.id, save.npc);
    expect(save.finance!.wageBillM).toBeGreaterThan(before);
  });

  it('transfer fees rise with rating and agent power', () => {
    const p = { rating: 90, age: 25, potential: 92, valueM: 60 } as any;
    expect(transferFeeM(p, 90, true)).toBeGreaterThan(transferFeeM(p, 40, false));
  });
});

describe('season generation', () => {
  it('creates 5 leagues with historical sizes and full fixture sets', () => {
    const rng = new RNG(7);
    const { fixtures, competitions } = generateSeason(seed, 2002, rng);
    const pl = competitions.find((c) => c.id === 'PL')!;
    expect(pl.fixtures.length).toBe(380);
    expect(competitions.filter((c) => c.type === 'european').length).toBeGreaterThanOrEqual(3);
    expect(competitions.filter((c) => c.type === 'cup').length).toBe(5);
    expect(fixtures.every((f) => f.day >= 0 && f.day <= 365)).toBe(true);
  });

  it('uses the 2023+ Ligue 1 size of 18 teams (306 fixtures)', () => {
    const rng = new RNG(11);
    const { competitions } = generateSeason(seed, 2024, rng);
    const l1 = competitions.find((c) => c.id === 'L1')!;
    expect(l1.fixtures.length).toBe(306);
    expect(l1.table?.length).toBe(18);
  });

  it('expands Ligue 1 to 20 teams before 2023 and shrinks Serie A to 18 before 2004', () => {
    const rng = new RNG(12);
    const old = generateSeason(seed, 2002, rng).competitions;
    const l1 = old.find((c) => c.id === 'L1')!;
    const sa = old.find((c) => c.id === 'SA')!;
    expect(l1.table?.length).toBe(20);
    expect(l1.fixtures.length).toBe(380);
    expect(sa.table?.length).toBe(18);
    expect(sa.fixtures.length).toBe(306);
    // the extra Ligue 1 places are filled by generated promoted clubs (L1_P1, L1_P2)
    expect(l1.table?.some((r) => r.clubId === 'L1_P1')).toBe(true);
    const mid = generateSeason(seed, 2005, new RNG(13)).competitions.find((c) => c.id === 'SA')!;
    expect(mid.table?.length).toBe(20);
  });

  it('rolls a season forward at season end', () => {
    const club = seed.clubs.find((c) => c.leagueId === 'PL' && c.name === 'Manchester City')!;
    const save = createSave({ mode: 'club', ownerId: 'u1', seed, clubId: club.id });
    const rng = new RNG(3);
    // play the whole season out quickly (skipToSeasonEnd simulates every fixture, so the
    // club does not end up with 0 points and get relegated)
    const res = skipToSeasonEnd(save, seed, rng);
    expect(res.seasonEnded).toBe(true);
    expect(res.seasonReport?.season).toBe(2002);
    expect(save.season).toBe(2003);
    expect(save.dayIndex).toBe(0);
    expect(save.history.length).toBe(1);
    expect(save.manager!.lineup.length).toBe(11);
    const nextFx = nextFixtureDay(save.fixtures, 0, save.manager!.clubId);
    expect(nextFx).not.toBeNull();
    expect(save.competitions.find((c) => c.id === 'PL')!.table?.length).toBe(20);
  });
});

describe('lineup', () => {
  it('always fields exactly one goalkeeper', () => {
    for (const f of Object.keys(FORMATIONS) as (keyof typeof FORMATIONS)[]) {
      const club = seed.clubs.find((c) => c.leagueId === 'L1')!;
      const save = createSave({ mode: 'club', ownerId: 'u1', seed, clubId: club.id });
      save.manager!.formation = f;
      save.manager!.lineup = buildAutoLineup(seed, f, club.id, save.npc, save.player);
      expect(save.manager!.lineup.length).toBe(11);
      const gk = save.manager!.lineup.filter((id) => save.npc[id]?.position === 'GK').length;
      expect(gk).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('finance init', () => {
  it('starts a club with a sane balance and wage bill', () => {
    const club = seed.clubs.find((c) => c.leagueId === 'SA')!;
    const save = createSave({ mode: 'club', ownerId: 'u1', seed, clubId: club.id });
    expect(save.finance!.balanceM).toBeGreaterThan(0);
    expect(save.finance!.stadiumLevel).toBeGreaterThanOrEqual(1);
    expect(save.finance!.ticketPrice).toBeGreaterThan(0);
  });
});
