/* ============================================================================
 * Squad page: sortable squad list for the managed club, player detail panel,
 * quick actions (make offer / release info), contract list.
 * ========================================================================== */
import React, { useMemo, useState } from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore, myClubId, myClub, squadOf } from '../state/store';
import { wageKFor } from '../core/abilities';
import { POSITION_LABELS } from '../i18n';
import { Badge, Card, Empty, Ovr, cls } from './common';
import type { NpcState } from '../core/types';
import type { PanelId } from './GameShell';

type SortKey = 'position' | 'rating' | 'age' | 'value' | 'goals' | 'name';

export default function Squad({ go }: { go: (p: PanelId) => void }) {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const makeOffer = useGameStore((s) => s.makeOffer);
  const toast = useGameStore((s) => s.toast);
  const [sort, setSort] = useState<SortKey>('position');
  const [selected, setSelected] = useState<string | null>(null);

  const myId = myClubId(save);
  const club = myClub(seed, save);
  const squad = useMemo(() => {
    const list = squadOf(save, myId);
    const posOrder: Record<string, number> = { GK: 0, CB: 1, LB: 1, RB: 1, CDM: 2, CM: 2, LM: 2, RM: 2, CAM: 3, LW: 4, RW: 4, SS: 4, CF: 5, ST: 5 };
    return [...list].sort((a, b) => {
      if (sort === 'position') return (posOrder[a.position] ?? 9) - (posOrder[b.position] ?? 9) || b.rating - a.rating;
      if (sort === 'rating') return b.rating - a.rating;
      if (sort === 'age') return a.age - b.age;
      if (sort === 'value') return b.valueM - a.valueM;
      if (sort === 'goals') return b.seasonGoals - a.seasonGoals || b.seasonAssists - a.seasonAssists;
      return a.name.localeCompare(b.name);
    });
  }, [save, myId, sort]);

  const sel: NpcState | null = selected ? (selected === 'CAREER' ? squad.find((s) => s.id === 'CAREER') ?? null : save.npc[selected] ?? null) : null;
  const selContract = selected && selected !== 'CAREER' ? save.contracts[selected] : undefined;
  const canTransact = save.mode !== 'career' && !!save.manager;

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between wrap">
        <div>
          <h2 style={{ fontSize: 22 }}>{club?.name} — Squad</h2>
          <div className="small muted">{squad.length} players · avg OVR {squad.length ? Math.round(squad.reduce((s, p) => s + p.rating, 0) / squad.length) : 0} · wage bill £{save.finance?.wageBillM.toFixed(1) ?? '—'}m/yr</div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className="small muted">Sort</span>
          <select className="select" style={{ width: 150 }} value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="position">Position</option><option value="rating">Rating</option><option value="age">Age</option><option value="value">Value</option><option value="goals">Goals + Assists</option><option value="name">Name</option>
          </select>
        </div>
      </div>

      <div className="pitch-wrap" style={{ gridTemplateColumns: '1.4fr 0.8fr' }}>
        <Card tight>
          <table className="table">
            <thead><tr><th>Pos</th><th>Player</th><th className="num">OVR</th><th className="num">Age</th><th className="num">Value</th><th className="num">Wage</th><th className="num">Apps</th><th className="num">G</th><th className="num">A</th><th>Status</th></tr></thead>
            <tbody>
              {squad.map((p) => (
                <tr key={p.id} className={cls(selected === p.id && 'me')} onClick={() => setSelected(p.id)} style={{ cursor: 'pointer' }}>
                  <td><span className="pos">{p.position}</span></td>
                  <td><b>{p.name}</b>{p.id === 'CAREER' && <Badge tone="amber">YOU</Badge>}{p.isNewDebut && <Badge tone="amber">NEW DEBUT</Badge>} <span className="tiny muted"></span></td>
                  <td className="num"><Ovr rating={p.rating} seed={seed} /></td>
                  <td className="num">{p.age}</td>
                  <td className="num">£{p.valueM.toFixed(1)}m</td>
                  <td className="num">£{p.wageK}k</td>
                  <td className="num">{p.seasonApps}</td>
                  <td className="num">{p.seasonGoals}</td>
                  <td className="num">{p.seasonAssists}</td>
                  <td>{p.injury ? <Badge tone="red">🚑 {p.injury.daysRemaining}d</Badge> : p.isNewDebut ? <Badge tone="amber">NEW DEBUT</Badge> : p.generated ? <Badge tone="blue">Academy</Badge> : <Badge tone="green">Fit</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {squad.length === 0 && <Empty>No players at this club.</Empty>}
        </Card>

        <Card title={sel ? sel.name : 'Player details'}>
          {!sel && <Empty>Select a player from the squad to see details, contract and actions.</Empty>}
          {sel && (
            <div className="col" style={{ gap: 10 }}>
              <div className="row" style={{ gap: 12 }}>
                <Ovr rating={sel.rating} seed={seed} />
                <div><div style={{ fontWeight: 800, fontSize: 16 }}>{sel.name}{sel.isNewDebut && <Badge tone="amber">NEW DEBUT</Badge>}</div><div className="small muted">{POSITION_LABELS[sel.position] ?? sel.position} · {sel.age} yrs · {sel.class}{sel.debutYear ? ` · debut ${sel.debutYear}` : ''}</div></div>
              </div>
              <div className="grid g2" style={{ gap: 6 }}>
                <div className="stat-tile"><span className="l">Potential</span><span className="n">{sel.potential}</span></div>
                <div className="stat-tile"><span className="l">Peak class</span><span className="n" style={{ fontSize: 14 }}>{sel.peakClass}</span></div>
                <div className="stat-tile"><span className="l">Value</span><span className="n">£{sel.valueM.toFixed(1)}m</span></div>
                <div className="stat-tile"><span className="l">Wage</span><span className="n">£{sel.wageK}k</span><span className="t">market £{wageKFor(sel.rating, sel.age)}k</span></div>
                <div className="stat-tile"><span className="l">Form / morale</span><span className="n">{sel.form.toFixed(1)} / {sel.morale}</span></div>
                <div className="stat-tile"><span className="l">Career</span><span className="n">{sel.careerGoals} G · {sel.careerAssists} A</span><span className="t">season {sel.seasonGoals}G {sel.seasonAssists}A</span></div>
              </div>
              {selContract ? (
                <div className="small muted">Contract: £{selContract.wageK}k/wk · {selContract.lengthYears} yrs · ends {selContract.endSeason} · release £{selContract.releaseClauseM}m</div>
              ) : sel.id !== 'CAREER' ? (
                <div className="small muted">No registered contract — renew in Transfers to secure the player.</div>
              ) : null}
              <div className="divider" />
              <div className="label" style={{ marginBottom: 0 }}>Top abilities</div>
              <div className="grid g2" style={{ gap: 4 }}>
                {Object.entries(sel.abilities).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => (
                  <div key={k} className="row between small"><span className="cap muted">{k.replace(/_/g, ' ')}</span><b>{Math.round(v as number)}</b></div>
                ))}
              </div>
              {canTransact && sel.id !== 'CAREER' && (
                <div className="col" style={{ gap: 6 }}>
                  <button className="btn primary sm" onClick={() => { toast(makeOffer(sel.id), 'info'); }}>List / receive offers (Transfers)</button>
                  <button className="btn sm" onClick={() => go('transfers')}>Open Transfers</button>
                </div>
              )}
              {sel.id === 'CAREER' && <button className="btn sm" onClick={() => go('player')}>Open player profile →</button>}
            </div>
          )}
        </Card>
      </div>

      {/* contracts expiring */}
      <Card title="Contracts ending this season" right={<span>Renew in Transfers</span>}>
        {(() => {
          const exp = Object.values(save.contracts).filter((c) => c.clubId === myId && c.endSeason <= save.season);
          if (!exp.length) return <Empty>No contracts expiring at the end of this season.</Empty>;
          return exp.map((c) => {
            const pl = save.npc[c.playerId];
            return (
              <div key={c.playerId} className="row between" style={{ padding: '6px 0', borderBottom: '1px dashed var(--border)' }}>
                <span>{pl?.name ?? c.playerId} <span className="muted small">· £{c.wageK}k/wk · ends {c.endSeason}</span></span>
                <button className="btn sm" onClick={() => { setSelected(c.playerId); go('transfers'); }}>Renew →</button>
              </div>
            );
          });
        })()}
      </Card>
    </div>
  );
}
