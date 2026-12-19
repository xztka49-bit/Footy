/* ============================================================================
 * Finance: club economy in GBP - revenue streams, wage bill, stadium,
 * season report and the youth academy (club modes).
 * ========================================================================== */
import React from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore, myClubId, myClub } from '../state/store';
import { dailyRunningCostM, dailyWageCostM, tvRevenueFor, prizeMoneyForPosition } from '../core/economy';
import { Badge, Bar, Card, Empty, Ovr, cls } from './common';

export default function Finance() {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const promote = useGameStore((s) => s.promoteYouthAction);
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
  const revenue = f.tvRevenueM + f.ticketRevenueM + f.jerseyRevenueM + f.prizeRevenueM + f.transferRevenueM;
  const spend = f.transferSpendM;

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
            ['TV money', f.tvRevenueM, 'var(--blue)'],
            ['Matchday tickets', f.ticketRevenueM, 'var(--accent)'],
            ['Jersey & merchandise', f.jerseyRevenueM, 'var(--amber)'],
            ['Prize money', f.prizeRevenueM, 'var(--purple)'],
            ['Player sales', f.transferRevenueM, 'var(--pink)'],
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
            <div className="stat-tile"><span className="l">Stadium capacity</span><span className="n">{club.stadiumCapacity.toLocaleString()}</span><span className="t">Level {f.stadiumLevel}</span></div>
            <div className="stat-tile"><span className="l">Ticket price</span><span className="n">£{f.ticketPrice}</span><span className="t">base £28 · away share 8%</span></div>
            <div className="stat-tile"><span className="l">Fan base</span><span className="n">{f.fanBaseM.toFixed(2)}m</span><span className="t">reputation {club.reputation}</span></div>
            <div className="stat-tile"><span className="l">Wage budget</span><span className="n">£{(mgr.wageBudgetK / 1000).toFixed(1)}m</span><span className="t">weekly £{mgr.wageBudgetK.toFixed(0)}k</span></div>
          </div>
          <p className="tiny muted" style={{ marginTop: 10 }}>Economy tables (spec §6): TV pool per league · live TV money £15m–£175m by position · ticket £28 base · away team share 8% · jersey revenue scales with fan base and star fame. Wage bill = Σ(wage × 52) for the squad. Season-end prize money follows final position.</p>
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
