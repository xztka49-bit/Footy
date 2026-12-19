/* ============================================================================
 * Lineup & tactics: pitch view with formation slots, click-to-swap, bench
 * list, auto-pick, formation & tactics selectors.
 * ========================================================================== */
import React, { useMemo, useState } from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore, myClubId, squadOf, roleAffinity } from '../state/store';
import { FORMATIONS, FORMATION_IDS } from '../core/constants';
import { calcOverall } from '../core/abilities';
import { Badge, Card, Empty, Ovr, cls } from './common';
import type { FormationId, NpcState } from '../core/types';

export default function Lineup() {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const setFormation = useGameStore((s) => s.setFormation);
  const swapSlots = useGameStore((s) => s.swapLineupSlots);
  const setLineup = useGameStore((s) => s.setLineup);
  const autoLineup = useGameStore((s) => s.autoLineup);
  const setTactics = useGameStore((s) => s.setTactics);
  const toast = useGameStore((s) => s.toast);
  const [selSlot, setSelSlot] = useState<number | null>(null);
  const [selPlayer, setSelPlayer] = useState<string | null>(null);

  const myId = myClubId(save);
  const mgr = save.manager;
  const formation: FormationId = mgr?.formation ?? '4-3-3';
  const slots = FORMATIONS[formation].slots;
  const lineup = (mgr?.lineup ?? []).slice(0, slots.length);
  while (lineup.length < slots.length) lineup.push('');
  const squad = useMemo(() => squadOf(save, myId).sort((a, b) => b.rating - a.rating), [save, myId]);
  const byId = useMemo(() => new Map(squad.map((p) => [p.id, p])), [squad]);
  const starters = new Set(lineup.filter(Boolean));
  const bench = squad.filter((p) => !starters.has(p.id));

  function clickSlot(i: number) {
    if (selPlayer) {
      // place the selected bench player into this slot (swap with whoever is there)
      const prevIdx = lineup.indexOf(selPlayer);
      const next = [...lineup];
      if (prevIdx >= 0) { next[prevIdx] = next[i]; next[i] = selPlayer; }
      else { next[i] = selPlayer; }
      setLineup(next);
      setSelPlayer(null); setSelSlot(null);
      return;
    }
    if (selSlot === null) { setSelSlot(i); return; }
    if (selSlot === i) { setSelSlot(null); return; }
    swapSlots(selSlot, i);
    setSelSlot(null);
  }
  function clickBench(id: string) {
    if (selSlot !== null) {
      const prevIdx = lineup.indexOf(id);
      const next = [...lineup];
      if (prevIdx >= 0) { next[prevIdx] = next[selSlot]; next[selSlot] = id; }
      else next[selSlot] = id;
      setLineup(next);
      setSelSlot(null); setSelPlayer(null);
      return;
    }
    setSelPlayer(selPlayer === id ? null : id);
  }

  if (!mgr) return <Empty>Lineup management is available in Club and Career Club modes.</Empty>;

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between wrap">
        <div><h2 style={{ fontSize: 22 }}>Lineup & Tactics</h2><div className="small muted">Click a slot then another slot (or a bench player) to swap. Auto-pick picks the best XI by role affinity and form.</div></div>
        <div className="row wrap" style={{ gap: 8 }}>
          <select className="select" style={{ width: 120 }} value={formation} onChange={(e) => { setFormation(e.target.value as FormationId); setSelSlot(null); setSelPlayer(null); }}>
            {FORMATION_IDS.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <button className="btn primary" onClick={() => { autoLineup(); setSelSlot(null); setSelPlayer(null); toast('Auto-picked the best available XI.', 'good'); }}>⚡ Auto-pick XI</button>
        </div>
      </div>

      <div className="pitch-wrap">
        {/* pitch */}
        <Card tight>
          <div className="pitch">
            <div className="pen top" /><div className="pen bot" />
            {slots.map((s, i) => {
              const pid = lineup[i];
              const pl = pid ? byId.get(pid) : undefined;
              return (
                <div key={i} className={cls('slot', selSlot === i && 'selected', !pl && 'empty', pl?.injury && 'injured')} style={{ left: `${s.x}%`, top: `${s.y}%` }} onClick={() => clickSlot(i)} title={pl ? `${pl.name} — ${pl.position}` : 'Empty slot'}>
                  <span className="pill">
                    {pl ? <><Ovr rating={pl.rating} seed={seed} /><b>{pl.name.split(' ').slice(-1)[0]}</b></> : <b>—</b>}
                  </span>
                  <span className="role">{s.role}{pl && pl.position !== s.role ? ` · ${pl.position}` : ''}</span>
                </div>
              );
            })}
          </div>
          <div className="tiny muted" style={{ marginTop: 8, textAlign: 'center' }}>
            {selSlot !== null ? `Slot ${selSlot + 1} (${slots[selSlot].role}) selected — pick another slot or a bench player to swap.` : selPlayer ? 'Bench player selected — click a pitch slot to bring them in.' : 'Tip: click a slot, then click another to swap positions.'}
          </div>
        </Card>

        {/* bench + tactics */}
        <div className="col" style={{ gap: 14 }}>
          <Card title="Bench & squad" right={<span>{bench.length} available</span>} tight>
            <div className="bench-list">
              {bench.map((p) => (
                <div key={p.id} className={cls('player-row', selPlayer === p.id && 'selected')} onClick={() => clickBench(p.id)}>
                  <span className="pos">{p.position}</span>
                  <Ovr rating={p.rating} seed={seed} />
                  <div className="grow"><div className="name ellipsis">{p.name} {p.id === 'CAREER' && <Badge tone="amber">YOU</Badge>}</div><div className="sub">{p.age} yrs · {p.class}{p.injury ? ` · 🚑 out ${p.injury.daysRemaining}d` : ''}</div></div>
                  {selSlot !== null && <Badge tone="green">Play here</Badge>}
                </div>
              ))}
              {bench.length === 0 && <Empty>Everyone is in the XI.</Empty>}
            </div>
          </Card>

          <Card title="Tactics">
            <div className="grid g3" style={{ gap: 8 }}>
              <div className="field"><label className="label">Mentality</label>
                <select className="select" value={mgr.tactics.mentality} onChange={(e) => setTactics({ mentality: e.target.value as any })}><option>Defensive</option><option>Balanced</option><option>Attacking</option></select></div>
              <div className="field"><label className="label">Pressing</label>
                <select className="select" value={mgr.tactics.pressing} onChange={(e) => setTactics({ pressing: e.target.value as any })}><option>Low</option><option>Medium</option><option>High</option></select></div>
              <div className="field"><label className="label">Tempo</label>
                <select className="select" value={mgr.tactics.tempo} onChange={(e) => setTactics({ tempo: e.target.value as any })}><option>Slow</option><option>Normal</option><option>Fast</option></select></div>
            </div>
            <p className="tiny muted" style={{ marginTop: 8 }}>Attacking mentality boosts your attack by 6% but leaves gaps; Defensive drops it 5%. Tactics persist for every match this season.</p>
          </Card>

          <Card title="XI summary">
            {(() => {
              const xi = lineup.map((id) => (id ? byId.get(id) : undefined)).filter(Boolean) as NpcState[];
              const avg = xi.length ? Math.round(xi.reduce((s, p) => s + p.rating, 0) / xi.length) : 0;
              const fitScore = slots.reduce((s, sl, i) => { const p = lineup[i] ? byId.get(lineup[i]) : undefined; return s + (p ? roleAffinity(p.position, sl.role) : 0); }, 0) / slots.length;
              const gks = xi.filter((p) => p.position === 'GK').length;
              return (
                <div className="grid g3" style={{ gap: 8 }}>
                  <div className="stat-tile"><span className="l">Avg OVR</span><span className="n">{avg}</span></div>
                  <div className="stat-tile"><span className="l">Role fit</span><span className="n">{Math.round(fitScore * 100)}%</span></div>
                  <div className="stat-tile"><span className="l">Goalkeeper</span><span className="n">{gks > 0 ? '✓' : '✗'}</span></div>
                </div>
              );
            })()}
            {!lineup.includes('CAREER') && save.player && save.player.clubId === myId && (
              <div className="small" style={{ marginTop: 8, color: 'var(--amber)' }}>⚠ You ({save.player.profile.name}) are not in the starting XI — you won’t play or earn match XP.</div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
