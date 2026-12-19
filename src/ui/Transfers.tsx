/* ============================================================================
 * Transfers: market (buy) + offers in/out + agents + contract renewals.
 * ========================================================================== */
import React, { useMemo, useState } from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore, myClubId } from '../state/store';
import { isTransferWindow } from '../core/calendar';
import { transferFeeM } from '../core/economy';
import { wageKFor } from '../core/abilities';
import { expiringContracts } from '../core/transfers';
import { careerOverall, renewalTermsFor } from '../core/career';
import { Badge, Card, Crest, Empty, Modal, Ovr, cls } from './common';
import type { NpcState } from '../core/types';

type Tab = 'market' | 'offers' | 'myagent' | 'agents' | 'contracts';

export default function Transfers() {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const makeOffer = useGameStore((s) => s.makeOffer);
  const acceptOffer = useGameStore((s) => s.acceptOffer);
  const rejectOffer = useGameStore((s) => s.rejectOffer);
  const counter = useGameStore((s) => s.counterOfferAction);
  const renew = useGameStore((s) => s.renew);
  const acceptCareer = useGameStore((s) => s.acceptCareerOfferAction);
  const rejectCareer = useGameStore((s) => s.rejectCareerOfferAction);
  const renewCareer = useGameStore((s) => s.renewCareer);
  const toast = useGameStore((s) => s.toast);
  const [tab, setTab] = useState<Tab>('offers');
  const [pos, setPos] = useState('ALL');
  const [leagueFilter, setLeagueFilter] = useState('ALL');
  const [minRating, setMinRating] = useState(70);
  const [maxAge, setMaxAge] = useState(40);
  const [query, setQuery] = useState('');
  const [renewFor, setRenewFor] = useState<string | null>(null);
  const [renewWage, setRenewWage] = useState(0);
  const [renewYears, setRenewYears] = useState(3);
  const [renewBonus, setRenewBonus] = useState(0);
  const [renewClause, setRenewClause] = useState(0);
  const [crWage, setCrWage] = useState(0); const [crYears, setCrYears] = useState(3); const [crBonus, setCrBonus] = useState(0); const [crClause, setCrClause] = useState(0); const [crSign, setCrSign] = useState(0);
  const [crInit, setCrInit] = useState(false);

  const myId = myClubId(save);
  const windowInfo = isTransferWindow(save.dayIndex);
  const canTransact = save.mode !== 'career' && !!save.manager;
  const pending = save.transfers.filter((t) => t.status === 'pending');
  const history = save.transfers.filter((t) => t.status !== 'pending').slice(0, 20);

  const market = useMemo(() => {
    const list = Object.values(save.npc).filter((n) => n.clubId !== myId && !n.generated && !n.awaySquad)
      .filter((n) => pos === 'ALL' || n.position === pos)
      .filter((n) => leagueFilter === 'ALL' || n.leagueId === leagueFilter)
      .filter((n) => n.rating >= minRating && n.age <= maxAge)
      .filter((n) => !query || n.name.toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => b.rating - a.rating);
    return list.slice(0, 60);
  }, [save.npc, myId, pos, leagueFilter, minRating, maxAge, query]);

  const expiring = canTransact ? expiringContracts(save, myId) : [];
  const careerOffers = (save.careerOffers ?? []);
  const pendingCareer = careerOffers.filter((o) => o.status === 'pending');
  const careerTerms = save.player ? renewalTermsFor(save, seed) : null;
  const myAgent = seed.agents.find((a) => a.id === save.agent?.agentId);
  // prefill the career renewal form once terms are known
  if (careerTerms && !crInit) {
    setCrWage(careerTerms.wageK); setCrYears(careerTerms.lengthYears); setCrBonus(careerTerms.goalBonusK); setCrClause(careerTerms.releaseClauseM); setCrSign(careerTerms.signingFeeK); setCrInit(true);
  }

  function openRenew(pl: NpcState) {
    const c = save.contracts[pl.id];
    setRenewFor(pl.id);
    setRenewWage(c?.wageK ?? Math.round(wageKFor(pl.rating, pl.age) * 1.1));
    setRenewYears(3); setRenewBonus(c?.goalBonusK ?? Math.round(pl.wageK * 0.12)); setRenewClause(c?.releaseClauseM ?? Math.round(pl.valueM * 2));
  }
  function submitRenew() {
    if (!renewFor) return;
    const msg = renew(renewFor, renewWage, renewYears, renewBonus, renewClause);
    toast(msg, msg.includes('signed') ? 'good' : 'bad');
    if (msg.includes('signed')) setRenewFor(null);
  }

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between wrap">
        <div>
          <h2 style={{ fontSize: 22 }}>Transfers, Agents & Contracts</h2>
          <div className="small muted">
            {windowInfo.open ? <>🟢 {windowInfo.label} is <b>open</b> — offers stay valid until day {save.transfers.find((t) => t.status === 'pending')?.expiresDay ?? '—'}</> : <>🔴 Transfer window closed ({windowInfo.label}) — you can still browse; new bids open in the next window (days 184–214 winter, 0–61 summer).</>}
          </div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {save.finance && <Badge tone={save.finance.balanceM >= 0 ? 'green' : 'red'}>Balance £{save.finance.balanceM.toFixed(1)}m</Badge>}
          {save.manager && <Badge tone="blue">Budget £{save.manager.transferBudgetM.toFixed(1)}m</Badge>}
          <Badge tone="amber">{pending.length} pending</Badge>
        </div>
      </div>

      <div className="tabs">
        <button className={cls('tab', tab === 'offers' && 'active')} onClick={() => setTab('offers')}>Offers {pending.length > 0 ? `(${pending.length})` : ''}</button>
        {save.player && <button className={cls('tab', tab === 'myagent' && 'active')} onClick={() => setTab('myagent')}>My agent {pendingCareer.length > 0 ? `(${pendingCareer.length})` : ''}</button>}
        <button className={cls('tab', tab === 'market' && 'active')} onClick={() => setTab('market')}>Market</button>
        <button className={cls('tab', tab === 'agents' && 'active')} onClick={() => setTab('agents')}>Agents ({seed.agents.length})</button>
        <button className={cls('tab', tab === 'contracts' && 'active')} onClick={() => setTab('contracts')}>Contracts {expiring.length ? `(${expiring.length})` : ''}</button>
      </div>

      {!canTransact && tab !== 'myagent' && <Card><Empty>Transfers are only available in Club and Career Club modes. In Career mode your agent handles moves — focus on training, skills and performances.</Empty></Card>}

      {/* ---------------- offers ---------------- */}
      {tab === 'offers' && canTransact && (
        <div className="col" style={{ gap: 14 }}>
          {pending.length === 0 && <Card><Empty>No pending offers. AI clubs bid for your players during open windows, or you can make offers from the Market tab.</Empty></Card>}
          {pending.map((o) => {
            const pl = save.npc[o.playerId];
            const otherId = o.direction === 'in' ? o.fromClubId : o.toClubId;
            const other = seed.clubs.find((c) => c.id === otherId);
            const agent = seed.agents.find((a) => a.id === o.agentId);
            return (
              <Card key={o.id} className="col">
                <div className="row between wrap" style={{ gap: 10 }}>
                  <div className="row" style={{ gap: 12 }}>
                    <Ovr rating={pl?.rating ?? 60} seed={seed} />
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 15 }}>{pl?.name ?? 'Unknown'} <Badge tone={o.direction === 'in' ? 'blue' : 'amber'}>{o.direction === 'in' ? 'INCOMING (buy)' : 'OUTGOING (bid for your player)'}</Badge></div>
                      <div className="small muted">{pl?.age} yrs · {pl?.position} · {other?.name} · agent {agent?.name ?? '—'} (power {agent?.power ?? '—'})</div>
                      <div className="small muted">{o.note}</div>
                    </div>
                  </div>
                  <div className="right">
                    <div className="tiny muted">FEE</div>
                    <div style={{ fontSize: 24, fontWeight: 900 }}>£{o.feeM}m</div>
                    <div className="tiny muted">expires day {o.expiresDay}</div>
                  </div>
                </div>
                <div className="row wrap" style={{ gap: 8 }}>
                  <Badge>Wage £{o.wageK}k/wk</Badge><Badge>{o.lengthYears} yr contract</Badge><Badge>Goal bonus £{o.goalBonusK}k</Badge><Badge>Release £{o.releaseClauseM}m</Badge><Badge>Agent fee £{o.agentFeeM}m</Badge>
                  {o.direction === 'in' && save.finance && <Badge tone={save.finance.balanceM >= o.feeM + o.agentFeeM ? 'green' : 'red'}>{save.finance.balanceM >= o.feeM + o.agentFeeM ? 'Affordable' : 'Insufficient funds'}</Badge>}
                </div>
                <div className="row between">
                  <button className="btn danger" onClick={() => toast(rejectOffer(o.id), 'info')}>Reject</button>
                  <div className="row" style={{ gap: 8 }}>
                    <button className="btn amber" onClick={() => { const m = counter(o.id); toast(m, m.includes('improved') ? 'good' : 'bad'); }}>Counter +15%</button>
                    <button className="btn primary" onClick={() => { const m = acceptOffer(o.id); toast(m, m.includes('signs') || m.includes('sold') ? 'good' : 'bad'); }}>{o.direction === 'in' ? 'Accept & sign' : 'Accept bid'}</button>
                  </div>
                </div>
              </Card>
            );
          })}
          {history.length > 0 && (
            <Card title="Offer history">
              <table className="table">
                <thead><tr><th>Player</th><th>Dir</th><th className="num">Fee</th><th>Status</th><th className="num">Day</th></tr></thead>
                <tbody>
                  {history.map((o) => <tr key={o.id}><td>{save.npc[o.playerId]?.name ?? o.playerId}</td><td>{o.direction === 'in' ? 'Buy' : 'Sell'}</td><td className="num">£{o.feeM}m</td><td><Badge tone={o.status === 'accepted' ? 'green' : o.status === 'rejected' ? 'red' : o.status === 'countered' ? 'amber' : undefined}>{o.status}</Badge></td><td className="num">{o.createdDay}</td></tr>)}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* ---------------- my agent (career player offers + renewal) ---------------- */}
      {tab === 'myagent' && save.player && (
        <div className="col" style={{ gap: 14 }}>
          <Card title={<>🧑‍💼 My agent <span className="right">{myAgent ? `${myAgent.name} · ${myAgent.tier} tier · standing ${save.agent?.standing ?? 0}/100` : 'No agent'}</span></>}>
            <div className="row between wrap" style={{ gap: 10 }}>
              <div className="small">
                <b>{save.player.profile.name}</b> · {save.player.profile.age} yrs · {save.player.class ?? ''} · value £{save.player.valueM.toFixed(1)}m · wage £{save.player.contract?.wageK ?? 0}k/wk
                <div className="muted">Offers arrive at the season end and in the January window when you perform. Your agent has generated {save.agent?.offersGenerated ?? 0} offer(s).</div>
              </div>
              {save.academy?.active && <Badge tone="blue">🎓 In the U19 academy — first-team call-up at 17</Badge>}
            </div>
          </Card>

          {pendingCareer.length === 0 && <Card><Empty>No offers for you right now. Perform well (goals, assists, high ratings) and your agent will bring bids at the season end or mid-season.</Empty></Card>}
          {pendingCareer.map((o) => {
            const buyer = seed.clubs.find((c) => c.id === o.toClubId);
            return (
              <Card key={o.id} className="col">
                <div className="row between wrap" style={{ gap: 10 }}>
                  <div className="row" style={{ gap: 12 }}>
                    <Crest club={buyer} size={34} />
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 15 }}>{buyer?.name ?? o.toClubId} <Badge tone={buyer?.isTopClub ? 'amber' : 'blue'}>{buyer?.leagueId}</Badge></div>
                      <div className="small muted">{o.note}</div>
                      <div className="tiny muted">Reason: {o.reason === 'season_end' ? 'Season-end review' : o.reason === 'mid_season' ? 'Mid-season window' : 'Agent found a club'} · expires day {o.expiresDay}</div>
                    </div>
                  </div>
                  <div className="right">
                    <div className="tiny muted">FEE</div>
                    <div style={{ fontSize: 24, fontWeight: 900 }}>£{o.feeM}m</div>
                  </div>
                </div>
                <div className="row wrap" style={{ gap: 8 }}>
                  <Badge>Wage £{o.wageK}k/wk</Badge><Badge>{o.lengthYears} yr contract</Badge><Badge>Goal bonus £{o.goalBonusK}k</Badge><Badge>Release £{o.releaseClauseM}m</Badge><Badge>Signing fee £{o.signingFeeK}k</Badge>
                </div>
                <div className="row between">
                  <button className="btn danger" onClick={() => toast(rejectCareer(o.id), 'info')}>Reject</button>
                  <button className="btn primary" onClick={() => toast(acceptCareer(o.id), 'good')}>Accept & sign for {buyer?.name ?? 'club'}</button>
                </div>
              </Card>
            );
          })}

          {careerOffers.filter((o) => o.status !== 'pending').length > 0 && (
            <Card title="Offer history">
              <table className="table">
                <thead><tr><th>Club</th><th className="num">Fee</th><th className="num">Wage</th><th>Status</th></tr></thead>
                <tbody>
                  {careerOffers.filter((o) => o.status !== 'pending').slice(0, 10).map((o) => (
                    <tr key={o.id}><td>{seed.clubs.find((c) => c.id === o.toClubId)?.name ?? o.toClubId}</td><td className="num">£{o.feeM}m</td><td className="num">£{o.wageK}k</td><td><Badge tone={o.status === 'accepted' ? 'green' : o.status === 'rejected' ? 'red' : undefined}>{o.status}</Badge></td></tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {careerTerms && (
            <Card title={<>📝 Renegotiate my contract <span className="right">Club: {seed.clubs.find((c) => c.id === save.player!.clubId)?.name ?? '—'}</span></>}>
              <p className="small muted" style={{ marginBottom: 10 }}>Your value has risen to £{save.player.valueM.toFixed(1)}m. The agent accepts a new deal with wage ≥ £{careerTerms.minWageK}k/week and release clause ≥ £{careerTerms.minReleaseClauseM}m.</p>
              <div className="grid g3">
                <div className="field"><label className="label">Wage (£k / week)</label><input className="input" type="number" value={crWage} onChange={(e) => setCrWage(+e.target.value || 0)} /></div>
                <div className="field"><label className="label">Length (years)</label><select className="select" value={crYears} onChange={(e) => setCrYears(+e.target.value)}>{[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
                <div className="field"><label className="label">Goal bonus (£k)</label><input className="input" type="number" value={crBonus} onChange={(e) => setCrBonus(+e.target.value || 0)} /></div>
                <div className="field"><label className="label">Release clause (£m)</label><input className="input" type="number" value={crClause} onChange={(e) => setCrClause(+e.target.value || 0)} /></div>
                <div className="field"><label className="label">Signing fee (£k)</label><input className="input" type="number" value={crSign} onChange={(e) => setCrSign(+e.target.value || 0)} /></div>
              </div>
              <div className="row between" style={{ marginTop: 12 }}>
                <button className="btn ghost" onClick={() => { setCrWage(careerTerms.wageK); setCrYears(careerTerms.lengthYears); setCrBonus(careerTerms.goalBonusK); setCrClause(careerTerms.releaseClauseM); setCrSign(careerTerms.signingFeeK); }}>Reset to expected terms</button>
                <button className="btn primary" onClick={() => { const m = renewCareer({ wageK: crWage, lengthYears: crYears, goalBonusK: crBonus, releaseClauseM: crClause, signingFeeK: crSign }); toast(m, m.includes('Signed') ? 'good' : 'bad'); }}>Offer new contract</button>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ---------------- market ---------------- */}
      {tab === 'market' && canTransact && (
        <>
          <Card tight>
            <div className="row wrap" style={{ gap: 8 }}>
              <input className="input" style={{ width: 180 }} placeholder="Search player…" value={query} onChange={(e) => setQuery(e.target.value)} />
              <select className="select" style={{ width: 120 }} value={pos} onChange={(e) => setPos(e.target.value)}>
                {['ALL', 'GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'ST', 'CF', 'SS'].map((p) => <option key={p} value={p}>{p === 'ALL' ? 'All positions' : p}</option>)}
              </select>
              <select className="select" style={{ width: 150 }} value={leagueFilter} onChange={(e) => setLeagueFilter(e.target.value)}>
                <option value="ALL">All leagues</option>{seed.leagues.map((l) => <option key={l.id} value={l.id}>{l.tier === 2 ? 'Tier 2 · ' : ''}{l.name}</option>)}
              </select>
              <label className="row small muted" style={{ gap: 6 }}>Min OVR <input className="input" type="number" style={{ width: 70 }} value={minRating} min={50} max={99} onChange={(e) => setMinRating(+e.target.value || 0)} /></label>
              <label className="row small muted" style={{ gap: 6 }}>Max age <input className="input" type="number" style={{ width: 66 }} value={maxAge} min={16} max={45} onChange={(e) => setMaxAge(+e.target.value || 45)} /></label>
              <span className="small muted">{market.length} shown</span>
            </div>
          </Card>
          <Card tight>
            <table className="table">
              <thead><tr><th>Player</th><th>Club</th><th className="num">OVR</th><th className="num">Age</th><th>Pos</th><th className="num">Value</th><th className="num">Est. fee</th><th className="num">Wage</th><th></th></tr></thead>
              <tbody>
                {market.map((n) => {
                  const c = seed.clubs.find((x) => x.id === n.clubId);
                  const hasOffer = save.transfers.some((t) => t.playerId === n.id && t.direction === 'in' && t.status === 'pending');
                  const fee = transferFeeM(n, 72, !!c?.isTopClub);
                  return (
                    <tr key={n.id}>
                      <td><b>{n.name}</b> {n.isNewDebut && <Badge tone="amber">NEW DEBUT</Badge>} <span className="tiny muted">{n.class}</span></td>
                      <td><span className="row" style={{ gap: 6 }}><Crest club={c} size={20} /><span className="ellipsis" style={{ maxWidth: 110 }}>{c?.name}</span></span></td>
                      <td className="num"><Ovr rating={n.rating} seed={seed} /></td>
                      <td className="num">{n.age}</td><td><span className="pos">{n.position}</span></td>
                      <td className="num">£{n.valueM.toFixed(1)}m</td>
                      <td className="num">£{fee.toFixed(1)}m</td>
                      <td className="num">£{wageKFor(n.rating, n.age)}k</td>
                      <td className="right"><button className="btn sm primary" disabled={hasOffer} onClick={() => toast(makeOffer(n.id), 'info')}>{hasOffer ? 'Offer sent' : 'Make offer'}</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {market.length === 0 && <Empty>No players match your filters.</Empty>}
          </Card>
        </>
      )}

      {/* ---------------- agents ---------------- */}
      {tab === 'agents' && (
        <div className="grid g3">
          {seed.agents.map((a) => {
            const offers = save.transfers.filter((t) => t.agentId === a.id).length;
            return (
              <Card key={a.id} className="col">
                <div className="row between"><b>{a.name}</b><Badge tone={a.tier === 'Elite' ? 'amber' : a.tier === 'Major' ? 'blue' : 'green'}>{a.tier}</Badge></div>
                <div className="small muted">{a.region} · {a.style}</div>
                <div className="row between small"><span className="muted">Negotiation power</span><b>{a.power}</b></div>
                <div className="progress amber"><i style={{ width: `${a.power}%` }} /></div>
                <div className="row between small"><span className="muted">Agent fee</span><b>{a.feePct}%</b></div>
                <div className="tiny muted">{a.autoGenerated ? 'Auto-generated agent (covers the rest of the market)' : `Named agent · ${offers} deal(s) in your save`}</div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ---------------- contracts ---------------- */}
      {tab === 'contracts' && canTransact && (
        <Card title="Squad contracts" right={<span>Expiring: {expiring.length}</span>}>
          <table className="table">
            <thead><tr><th>Player</th><th className="num">OVR</th><th className="num">Wage</th><th>Length</th><th className="num">Ends</th><th className="num">Release</th><th></th></tr></thead>
            <tbody>
              {Object.values(save.npc).filter((n) => n.clubId === myId).sort((a, b) => b.rating - a.rating).map((n) => {
                const c = save.contracts[n.id];
                const expiringNow = c ? c.endSeason <= save.season : false;
                return (
                  <tr key={n.id}>
                    <td><b>{n.name}</b> <span className="tiny muted">{n.position} · {n.age}</span></td>
                    <td className="num"><Ovr rating={n.rating} seed={seed} /></td>
                    <td className="num">£{c?.wageK ?? n.wageK}k</td>
                    <td>{c ? `${c.lengthYears} yrs` : <Badge tone="amber">No contract</Badge>}</td>
                    <td className="num">{c ? <span style={{ color: expiringNow ? 'var(--red)' : undefined }}>{c.endSeason}</span> : '—'}</td>
                    <td className="num">£{c?.releaseClauseM ?? '—'}m</td>
                    <td className="right"><button className="btn sm" onClick={() => openRenew(n)}>Renew</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {/* renew modal */}
      {renewFor && save.npc[renewFor] && (
        <Modal title={`Renew contract — ${save.npc[renewFor].name}`} onClose={() => setRenewFor(null)}>
          {(() => { const pl = save.npc[renewFor]; const exp = Math.round(wageKFor(pl.rating, pl.age) * 1.1 * 0.85); return (
            <>
              <p className="small muted" style={{ marginBottom: 10 }}>The agent expects at least £{exp}k/week. Below that the offer is rejected.</p>
              <div className="grid g2">
                <div className="field"><label className="label">Wage (£k / week)</label><input className="input" type="number" value={renewWage} onChange={(e) => setRenewWage(+e.target.value || 0)} /></div>
                <div className="field"><label className="label">Length (years)</label><select className="select" value={renewYears} onChange={(e) => setRenewYears(+e.target.value)}>{[1, 2, 3, 4, 5].map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
                <div className="field"><label className="label">Goal bonus (£k)</label><input className="input" type="number" value={renewBonus} onChange={(e) => setRenewBonus(+e.target.value || 0)} /></div>
                <div className="field"><label className="label">Release clause (£m)</label><input className="input" type="number" value={renewClause} onChange={(e) => setRenewClause(+e.target.value || 0)} /></div>
              </div>
              <div className="row between" style={{ marginTop: 14 }}>
                <button className="btn ghost" onClick={() => setRenewFor(null)}>Cancel</button>
                <button className="btn primary" onClick={submitRenew}>Offer contract</button>
              </div>
            </>
          ); })()}
        </Modal>
      )}
    </div>
  );
}
