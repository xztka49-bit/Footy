/* ============================================================================
 * Skills page: 30 exclusive skills in 4 categories, position-filtered,
 * levels 0..10, daily training progress, instant upgrade with TS tokens.
 * ========================================================================== */
import React, { useMemo, useState } from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore } from '../state/store';
import { groupSkills, SKILL_MAX_LEVEL, tsTokenUpgradeCost, skillBonusPct } from '../core/skills';
import { ABILITY_LABELS_EN } from '../core/constants';
import { Badge, Card, Empty, cls } from './common';
import type { Position } from '../core/types';

export default function Skills() {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const upgrade = useGameStore((s) => s.upgradeSkill);
  const toast = useGameStore((s) => s.toast);
  const [cat, setCat] = useState<string>('all');
  const p = save.player;

  const groups = useMemo(() => groupSkills(seed.skills), [seed]);
  const position = (p?.profile.position ?? 'ST') as Position;
  const available = seed.skills.filter((s) => s.positions.includes(position));
  const shown = cat === 'all' ? groups : groups.filter((g) => g.category === cat);

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between wrap">
        <div>
          <h2 style={{ fontSize: 22 }}>Skills — 30 exclusive skills</h2>
          <div className="small muted">
            {p ? <>Position <b>{position}</b> · {available.length} of 30 skills available to you · each level gives +{skillBonusPct(1)}% to its primary ability (L10 = +{skillBonusPct(10)}%)</> : 'Career modes unlock skills for your player.'}
          </div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Badge tone="amber">🎫 {save.tsTokens} TS tokens</Badge>
          {p && <Badge tone="green">{Object.values(p.skills.levels).filter((l) => l > 0).length} / {available.length} unlocked</Badge>}
        </div>
      </div>

      <div className="tabs">
        <button className={cls('tab', cat === 'all' && 'active')} onClick={() => setCat('all')}>All ({seed.skills.length})</button>
        {groups.map((g) => <button key={g.category} className={cls('tab', cat === g.category && 'active')} onClick={() => setCat(g.category)}>{g.category} ({g.skills.length})</button>)}
      </div>

      {!p && <Card><Empty>Skills are trained by the career player. In Club mode your NPC squad develops automatically through the NPC auto-growth system (age brackets: Youth 16–21, Rising 22–25, Peak Prime 26–29, Veteran 30–32, Declining 33+).</Empty></Card>}

      {shown.map((g) => (
        <div key={g.category}>
          <div className="card-title" style={{ marginBottom: 8 }}>{g.category}</div>
          <div className="grid g3">
            {g.skills.map((s) => {
              const allowed = s.positions.includes(position);
              const lvl = p?.skills.levels[s.id] ?? 0;
              const prog = p?.skills.progress[s.id] ?? 0;
              const cost = tsTokenUpgradeCost(lvl);
              const canUp = !!p && allowed && lvl < SKILL_MAX_LEVEL && save.tsTokens >= cost;
              return (
                <div key={s.id} className={cls('skill-card', !allowed && 'locked')}>
                  <div className="sname">
                    <span className="grow">{s.name}</span>
                    {allowed ? <Badge tone={lvl > 0 ? 'green' : 'blue'}>{lvl > 0 ? `Lv ${lvl}` : 'Locked'}</Badge> : <Badge>Not for {position}</Badge>}
                  </div>
                  <div className="sdesc">{s.description}</div>
                  <div className="skill-pips" title={`Level ${lvl} / ${SKILL_MAX_LEVEL}`}>
                    {Array.from({ length: SKILL_MAX_LEVEL }).map((_, i) => <i key={i} className={i < lvl ? 'on' : i === lvl && allowed ? 'next' : ''} />)}
                  </div>
                  <div className="row between tiny muted">
                    <span>Primary: {ABILITY_LABELS_EN[s.primaryAbility]}{s.secondaryAbility ? ` + ${ABILITY_LABELS_EN[s.secondaryAbility]}` : ''}</span>
                    <span>{lvl > 0 ? `+${skillBonusPct(lvl)}%` : '—'}</span>
                  </div>
                  {allowed && p && (
                    <>
                      <div className="row between tiny"><span className="muted">Daily training</span><span>{lvl >= SKILL_MAX_LEVEL ? 'MAX' : `${prog}/100`}</span></div>
                      <div className="progress blue" style={{ height: 4 }}><i style={{ width: `${lvl >= SKILL_MAX_LEVEL ? 100 : prog}%` }} /></div>
                      <div className="row between" style={{ marginTop: 2 }}>
                        <span className="tiny muted">Positions: {s.positions.join(' ')}</span>
                        <button className="btn sm amber" disabled={!canUp} onClick={() => toast(upgrade(s.id), 'good')} title={`Upgrade with ${cost} TS token(s)`}>
                          {lvl >= SKILL_MAX_LEVEL ? 'Max level' : `🎫 ${cost} → Lv ${lvl + 1}`}
                        </button>
                      </div>
                    </>
                  )}
                  {!allowed && <div className="tiny muted">Positions: {s.positions.join(' ')}</div>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
