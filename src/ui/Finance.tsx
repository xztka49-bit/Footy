/* ============================================================================
 * Finance: club economy in GBP - revenue streams, wage bill, stadium,
 * season report and the youth academy (club modes).
 * ========================================================================== */
import React from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore, myClubId, myClub } from '../state/store';
import { dailyRunningCostM, dailyWageCostM, tvRevenueFor, prizeMoneyForPosition, dealOffersFor, stadiumUpgradeCostM, stadiumCapacityAt, coachBonusMult } from '../core/economy';
import { COACH_DEFS } from '../core/constants';
import { Badge, Bar, Card, Empty, Ovr, cls } from './common';

export default function Finance() {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const promote = useGameStore((s) => s.promoteYouthAction);
  const signDealAction = useGameStore((s) => s.signDealAction);
  const hireCoach = useGameStore((s) => s.hireCoach);
  const upgradeStadium = useGameStore((s) => s.upgradeStadium);
  const toast = useGameStore((s) => s.toast);
  const f = save.finance;
  const club = myClub(seed, save);
  const myId = myClubId(save);
  const mgr = save.manager;

  if (!f || !club || !mgr) {
    return (
      <div className="col" style={{ gap: 14 }}>
        <Card title="Finance"><Empty>Club finances are managed in Club and Career Club modes. In Career mode your contract, bonuses and endorsements are tracked on your Player page.</Empty></Card>
      </div>
    );
  }

  const table = save.competitions.find((c) => c.id === club.leagueId)?.table ?? [];
  const sorted = [...table].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
  const pos = Math.max(1, sorted.findIndex((r) => r.clubId === myId) + 1);
  const tvProj = tvRevenueFor(club.leagueId, pos);
  const prizeProj = prizeMoneyForPosition(pos, table.length || club.leagueId ? seed.leagues.find((l) => l.id === club.leagueId)?.teams ?? 20 : 20);
  const dailyWage = dailyWageCostM(f);
  const dailyCost = dailyRunningCostM(club, f);
  const annualWage = f.wageBillM;
  const sponsorRev = f.sponsorRevenueM ?? 0;
  const tvLiveRev = f.tvLiveRevenueM ?? 0;
  const marketRev = f.marketRevenueM ?? 0;
  const revenue = f.tvRevenueM + f.ticketRevenueM + f.jerseyRevenueM + f.prizeRevenueM + f.transferRevenueM + sponsorRev + tvLiveRev + marketRev;
  const spend = f.transferSpendM;
  const offers = dealOffersFor(club, club.leagueId, save.season);
  const capNow = stadiumCapacityAt(club, f.stadiumLevel);
  const nextCost = stadiumUpgradeCostM(f.stadiumLevel);
  const curCoach = COACH_DEFS.find((c) => c.id === f.coachId);

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between wrap">
        <div><h2 style={{ fontSize: 22 }}>{club.name} — Finance</h2><div className="small muted">All amounts in GBP (£). Season {save.season}-{String((save.season + 1) % 100).padStart(2, '0')}.</div></div>
        <Badge tone={f.balanceM >= 0 ? 'green' : 'red'} dot>{f.balanceM >= 0 ? 'In the black' : 'In the red'}</Badge>
      </div>

      <div className="grid g4">
        <div className="stat-tile"><span className="l">Balance</span><span className="n" style={{ color: f.balanceM >= 0 ? '#86efac' : '#fca5a5' }}>£{f.balanceM.toFixed(1)}m</span><span className="t">Transfer budget £{mgr.transferBudgetM.toFixed(1)}m</span></div>
        <div className="stat-tile"><span className="l">Wage bill</span><span className="n">£{annualWage.toFixed(1)}m</span><span className="t">£{dailyWage.toFixed(3)}m / day · budget £{(mgr.wageBudgetK / 1000).toFixed(1)}m</span></div>
        <div className="stat-tile"><span className="l">Running costs</span><span className="n">£{dailyCost.toFixed(3)}m</span><span className="t">per day (stadium, staff, academy)</span></div>
        <div className="stat-tile"><span className="l">Projected finish</span><span className="n">{pos}{['st', 'nd', 'rd'][pos - 1] ?? 'th'}</span><span className="t">TV £{tvProj.toFixed(1)}m · Prize £{prizeProj.toFixed(1)}m</span></div>
      </div>

      <div className="grid g2">
        <Card title="Revenue this season">
          {[
            ['TV money (pool)', f.tvRevenueM, 'var(--blue)'],
            ['Matchday tickets', f.ticketRevenueM, 'var(--accent)'],
            ['Jersey & merchandise', f.jerseyRevenueM, 'var(--amber)'],
            ['Prize money', f.prizeRevenueM, 'var(--purple)'],
            ['Player sales', f.transferRevenueM, 'var(--pink)'],
            ['Sponsor & advertising', sponsorRev, 'var(--teal, #14b8a6)'],
            ['Live TV rights', tvLiveRev, 'var(--blue)'],
            ['Market income', marketRev, 'var(--accent)'],
          ].map(([label, val, color]) => (
            <div key={label as string} style={{ marginBottom: 10 }}>
              <div className="row between small"><span>{label}</span><b>£{(val as number).toFixed(1)}m</b></div>
              <Bar value={(val as number)} max={Math.max(1, revenue)} color={color as string} />
            </div>
          ))}
          <div className="divider" />
          <div className="row between"><b>Total revenue</b><b>£{revenue.toFixed(1)}m</b></div>
          <div className="row between"><b>Transfer spend</b><b>£{spend.toFixed(1)}m</b></div>
          <div className="row between" style={{ marginTop: 4 }}><b>Net (before wages & costs)</b><b style={{ color: revenue - spend >= 0 ? '#86efac' : '#fca5a5' }}>£{(revenue - spend).toFixed(1)}m</b></div>
        </Card>

        <Card title="Club & stadium">
          <div className="grid g2" style={{ gap: 8 }}>
            <div className="stat-tile"><span className="l">Stadium capacity</span><span className="n">{capNow.toLocaleString()}</span><span className="t">Level {f.stadiumLevel} / 5</span></div>
            <div className="stat-tile"><span className="l">Ticket price</span><span className="n">£{f.ticketPrice}</span><span className="t">base £28 · away share 8%</span></div>
            <div className="stat-tile"><span className="l">Fan base</span><span className="n">{f.fanBaseM.toFixed(2)}m</span><span className="t">reputation {club.reputation}</span></div>
            <div className="stat-tile"><span className="l">Wage budget</span><span className="n">£{(mgr.wageBudgetK / 1000).toFixed(1)}m</span><span className="t">weekly £{mgr.wageBudgetK.toFixed(0)}k</span></div>
          </div>
          <div className="row between" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
            <div className="small muted">
              {nextCost === null ? 'Stadium is at maximum level.' : <>Next upgrade: <b>£{nextCost}m</b> → level {f.stadiumLevel + 1} · capacity {stadiumCapacityAt(club, f.stadiumLevel + 1).toLocaleString()} · ticket prices +12%</>}
            </div>
            <button className="btn sm primary" disabled={nextCost === null || f.balanceM < (nextCost ?? Infinity)} onClick={() => { const m = upgradeStadium(); toast(m, m.startsWith('Stadium upgraded') ? 'good' : 'info'); }}>Upgrade stadium</button>
          </div>
          {(mgr.stadiumInvestmentM ?? 0) > 0 && <div className="tiny muted" style={{ marginTop: 4 }}>Total stadium investment: £{(mgr.stadiumInvestmentM ?? 0).toFixed(1)}m</div>}
          <p className="tiny muted" style={{ marginTop: 10 }}>Economy tables (spec §6): TV pool per league · live TV money £15m–£175m by position · ticket £28 base · away team share 8% · jersey revenue scales with fan base and star fame. Wage bill = Σ(wage × 52) for the squad. Season-end prize money follows final position.</p>
        </Card>
      </div>

      <div className="grid g2">
        <Card title="Commercial deals">
          <p className="small muted" style={{ marginBottom: 8 }}>Sign a sponsor or live TV rights deal for this season. Income accrues daily. Current deals: <b>sponsor £{(f.sponsorDealM ?? 0).toFixed(1)}m</b> · <b>live TV £{(f.tvDealM ?? 0).toFixed(1)}m</b> per season.</p>
          {offers.map((o) => (
            <div key={o.id} className="row between" style={{ gap: 8, padding: '6px 0', borderBottom: '1px dashed var(--border)' }}>
              <div className="col" style={{ gap: 2 }}>
                <span className="small"><Badge tone={o.kind === 'sponsor' ? 'green' : 'blue'}>{o.tier}</Badge> <b>{o.label}</b></span>
                <span className="tiny muted">{o.blurb} · {o.years} yr</span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <span style={{ fontWeight: 800 }}>£{o.valueM.toFixed(1)}m</span>
                <button className="btn sm primary" onClick={() => { const m = signDealAction(o.id); toast(m, 'good'); }}>Sign</button>
              </div>
            </div>
          ))}
        </Card>

        <Card title="Head coach">
          <div className="row between" style={{ marginBottom: 8 }}>
            <div className="small">
              {curCoach ? <><b>{curCoach.name}</b> · rating {curCoach.rating} · salary £{(f.coachSalaryM ?? 0).toFixed(1)}m/yr · strength +{Math.round((coachBonusMult(curCoach.rating) - 1) * 100)}%</> : <span className="muted">No head coach hired — team strength bonus +0%</span>}
            </div>
            {curCoach && <button className="btn sm danger" onClick={() => { toast(hireCoach(null), 'info'); }}>Dismiss</button>}
          </div>
          <div className="col" style={{ gap: 4, maxHeight: 260, overflowY: 'auto' }}>
            {[...COACH_DEFS].sort((a, b) => b.rating - a.rating).map((c) => (
              <div key={c.id} className="row between" style={{ gap: 8, padding: '4px 0', borderBottom: '1px dashed var(--border)' }}>
                <div className="col" style={{ gap: 1 }}>
                  <span className="small"><b>{c.name}</b> <span className="muted">· {c.style}</span></span>
                  <span className="tiny muted">Rating {c.rating} · bonus +{Math.round((coachBonusMult(c.rating) - 1) * 100)}% · preferred {c.preferredFormation ?? '—'}</span>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <span className="small" style={{ fontWeight: 700 }}>£{c.salaryM.toFixed(1)}m</span>
                  <button className="btn sm" disabled={f.coachId === c.id || f.balanceM < c.salaryM} onClick={() => { const m = hireCoach(c.id); toast(m, 'good'); }}>{f.coachId === c.id ? 'Hired' : 'Hire'}</button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card title={<>🎓 Youth Academy <span className="right">Level {mgr.academyLevel} / 5 · cooldown {mgr.youthPromotionCooldown ?? 0} days</span></>}>
        <p className="small muted" style={{ marginBottom: 10 }}>Promote a prospect (16–18 yrs, potential +8–22 above rating) into your first-team squad. Higher academy levels produce better and more graduates; a 60-day cooldown applies between intakes.</p>
        <div className="row between">
          <div className="row wrap" style={{ gap: 6 }}>
            <Badge tone="blue">1–2 graduates per intake</Badge><Badge>Potential +8..22</Badge><Badge tone="green">Level ≥ 3 → 2 graduates</Badge>
          </div>
          <button className="btn primary" disabled={(mgr.youthPromotionCooldown ?? 0) > 0} onClick={() => { const m = promote(); toast(m, m.includes('Promoted') ? 'good' : 'info'); }}>Promote a youth prospect</button>
        </div>
        <div className="divider" />
        <div className="label">Academy graduates in your squad</div>
        {Object.values(save.npc).filter((n) => n.clubId === myId && n.generated).slice(0, 12).map((n) => (
          <div key={n.id} className="row between small" style={{ padding: '4px 0', borderBottom: '1px dashed var(--border)' }}>
            <span className="row" style={{ gap: 8 }}><Ovr rating={n.rating} seed={seed} /><b>{n.name}</b> <span className="muted">{n.age} yrs · {n.position} · pot {n.potential}</span></span>
            <span className="muted">£{n.valueM.toFixed(1)}m</span>
          </div>
        ))}
      </Card>
    </div>
  );
}
