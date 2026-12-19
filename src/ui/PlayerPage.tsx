/* ============================================================================
 * Player profile: career player attributes (22 abilities incl. Penalties),
 * ability point spending, XP progress, contract, lifestyle stats, and the
 * TS token shop (real-money token packages).
 * ========================================================================== */
import React, { useMemo, useState } from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore } from '../state/store';
import { ALL_ABILITIES, ABILITY_LABELS_EN } from '../core/constants';
import { calcOverall, playerValueM, TS_PER_ABILITY_POINT, goalInvolvementChance } from '../core/abilities';
import { careerClass, renewalTermsFor } from '../core/career';
import { abilityLabel, POSITION_LABELS } from '../i18n';
import { Badge, Bar, Card, Empty, Modal, Ovr, cls } from './common';

const ABILITY_DESC: Record<string, string> = {
  shooting: 'Finishing inside the box', short_passing: 'Accuracy of quick ground passes', long_passing: 'Range and accuracy of long balls',
  dribbling: 'Close control and beating players', pace: 'Sprint speed and acceleration', positioning: 'Finding space & goal scoring spots',
  vision: 'Spotting runs and creative passes', pass_lane_finder: 'Threading passes through tight lanes', creativity: 'Flair, flicks and unpredictability',
  stamina: 'Endurance over 90 minutes', strength: 'Shielding the ball and duels', heading: 'Aerial ability', long_shots: 'Shooting from distance',
  free_kick: 'Set-piece delivery', interceptions: 'Reading and cutting out passes', tackling: 'Winning the ball cleanly', defending: 'Overall defensive positioning',
  gk_diving: 'Shot-stopping dives', gk_reflexes: 'Reaction saves', gk_handling: 'Holding and parrying shots', gk_arm_movement: 'Reach and distribution', penalties: 'Composure from 12 yards',
};

export default function PlayerPage() {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const language = useGameStore((s) => s.language);
  const spend = useGameStore((s) => s.spendAbilityPoint);
  const convertTs = useGameStore((s) => s.convertTsToPoints);
  const renewCareer = useGameStore((s) => s.renewCareer);
  const toast = useGameStore((s) => s.toast);
  const [showShop, setShowShop] = useState(false);
  const [showRenew, setShowRenew] = useState(false);
  const [rw, setRw] = useState(0); const [ry, setRy] = useState(3); const [rb, setRb] = useState(0); const [rc, setRc] = useState(0); const [rs, setRs] = useState(0);
  const p = save.player;

  const overall = p ? calcOverall(p.abilities, p.profile.position) : 0;
  const clsName = p ? (p.class || careerClass(save, seed)) : '';
  const terms = p ? renewalTermsFor(save, seed) : null;
  const agent = seed.agents.find((a) => a.id === save.agent?.agentId);
  const chance = p ? goalInvolvementChance(overall, p.profile.position, clsName) : null;
  const sorted = useMemo(() => p ? [...ALL_ABILITIES].sort((a, b) => p.abilities[b] - p.abilities[a]) : [], [p]);

  if (!p) {
    return (
      <div className="col" style={{ gap: 14 }}>
        <Card title="Career player"><Empty>Club mode has no career player. Your squad is managed in the Squad, Lineup and Transfers tabs. Switch to Career or Career Club mode to build an individual player.</Empty></Card>
        <TsShop show={showShop} onToggle={() => setShowShop(!showShop)} />
      </div>
    );
  }

  const pts = p.abilityState.availableAbilityPoints;
  const nextLevel = p.abilityState.xpToNextLevel;
  const expectedValue = playerValueM(overall, p.profile.age, Math.min(99, overall + 12));

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between wrap">
        <div className="row" style={{ gap: 14 }}>
          <Ovr rating={overall} seed={seed} />
          <div>
            <h2 style={{ fontSize: 22 }}>{p.profile.name} <Badge tone="amber">{p.profile.position} · {POSITION_LABELS[p.profile.position]}</Badge> <Badge tone={clsName === 'Legendary Class' ? 'amber' : clsName === 'World Class' ? 'purple' : clsName === 'Rising Star Class' ? 'blue' : clsName === 'Special Class' ? 'green' : 'red'}>{clsName}</Badge></h2>
            <div className="small muted">{p.profile.nationality} · {p.profile.age} yrs · {p.profile.heightCm}cm / {p.profile.weightKg}kg · {p.profile.preferredFoot}-footed · #{p.jerseyNumber} · {p.profile.position === 'GK' ? 'Goalkeeper' : 'Outfield'}</div>
          </div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Badge tone="blue">Value £{p.valueM.toFixed(1)}m</Badge>
          <Badge tone="amber">🎫 {save.tsTokens} TS tokens</Badge>
          <button className="btn sm primary" disabled={save.tsTokens < TS_PER_ABILITY_POINT} onClick={() => toast(convertTs(1), save.tsTokens >= TS_PER_ABILITY_POINT ? 'good' : 'bad')} title={`Convert ${TS_PER_ABILITY_POINT} TS tokens into 1 ability point`}>Convert {TS_PER_ABILITY_POINT} TS → +1 pt</button>
          <button className="btn sm amber" onClick={() => setShowShop(!showShop)}>TS Token Shop</button>
        </div>
      </div>

      {save.academy?.active && (
        <Card title={<>🎓 Youth Academy <Badge tone="blue">U19 academy league</Badge></>}>
          <div className="row between wrap" style={{ gap: 8 }}>
            <div className="small">
              <b>{p.profile.name}</b> is registered in the <b>{seed.clubs.find((c) => c.id === p.clubId)?.name ?? 'club'} U19</b> academy side.
              Academy apps {save.academy.apps} · goals {save.academy.goals} · assists {save.academy.assists}. Days in academy: {save.academy.days}.
            </div>
            <div className="small muted">Promotion to the first team: at age <b>17</b> with overall <b>≥ 62</b> (otherwise at 19).</div>
          </div>
          <Bar value={Math.min(100, overall)} tone="blue" />
          <div className="tiny muted" style={{ marginTop: 4 }}>Current overall {overall} — the coach calls you up as soon as you are 17 and good enough.</div>
        </Card>
      )}

      <div className="grid g4">
        <div className="stat-tile"><span className="l">Class tier</span><span className="n" style={{ fontSize: 15 }}>{clsName}</span><span className="t">Goal involvement {chance ? `${Math.round(chance.involved * 100)}%` : '—'} per match</span></div>
        <div className="stat-tile"><span className="l">Agent</span><span className="n" style={{ fontSize: 15 }}>{agent?.name ?? '—'}</span><span className="t">{agent ? `${agent.tier} · standing ${save.agent?.standing ?? 0}/100 · ${save.agent?.totalOffers ?? 0} offers` : 'No agent'}</span></div>
        <div className="stat-tile"><span className="l">Value</span><span className="n">£{p.valueM.toFixed(1)}m</span><span className="t">Projected £{expectedValue.toFixed(1)}m</span></div>
        <div className="stat-tile"><span className="l">Ability points</span><span className="n">{pts}</span><span className="t">10 TS = 1 pt · 10 training days ≈ 1 bar</span></div>
      </div>

      <div className="grid g4">
        <div className="stat-tile"><span className="l">Morale</span><span className="n">{Math.round(p.morale)}</span><Bar value={p.morale} /></div>
        <div className="stat-tile"><span className="l">Fitness</span><span className="n">{Math.round(p.fitness)}%</span><Bar value={p.fitness} tone={p.fitness < 60 ? 'red' : undefined} /></div>
        <div className="stat-tile"><span className="l">Form</span><span className="n">{p.form.toFixed(1)}</span><Bar value={p.form * 10} tone="amber" /></div>
        <div className="stat-tile"><span className="l">Fame</span><span className="n">{Math.round(p.fame)}</span><Bar value={p.fame} tone="blue" /></div>
        <div className="stat-tile"><span className="l">Manager trust</span><span className="n">{Math.round(p.trustManager)}</span><Bar value={p.trustManager} /></div>
        <div className="stat-tile"><span className="l">Team chemistry</span><span className="n">{Math.round(p.teamChemistry)}%</span><Bar value={p.teamChemistry} /></div>
        <div className="stat-tile"><span className="l">Followers</span><span className="n">{p.followers.toLocaleString()}</span><span className="t">Fans {p.fans.toLocaleString()}</span></div>
        <div className="stat-tile"><span className="l">Sponsor interest</span><span className="n">{Math.round(p.sponsorInterest)}</span><Bar value={p.sponsorInterest} tone="amber" /></div>
      </div>

      {showShop && <TsShop show={showShop} onToggle={() => setShowShop(!showShop)} />}

      <div className="pitch-wrap" style={{ gridTemplateColumns: '1.15fr 0.85fr' }}>
        {/* abilities */}
        <Card title={<>Attributes — 22 abilities (incl. Penalties) <span className="right">{pts} point{pts === 1 ? '' : 's'} to spend</span></>}>
          {pts > 0 && <div className="small" style={{ color: 'var(--amber)', marginBottom: 8 }}>You have <b>{pts}</b> ability point{pts === 1 ? '' : 's'}. Click <b>+</b> on any attribute to invest (+1 each).</div>}
          {sorted.map((k) => {
            const v = p.abilities[k];
            const color = v >= 85 ? 'linear-gradient(90deg,#f59e0b,#ef4444)' : v >= 75 ? 'linear-gradient(90deg,#22c55e,#86efac)' : v >= 60 ? 'linear-gradient(90deg,#3b82f6,#93c5fd)' : 'linear-gradient(90deg,#64748b,#94a3b8)';
            return (
              <div key={k} className="ability-row">
                <div className="an">{abilityLabel(k, language, seed.burmeseLabels)}<small>{ABILITY_DESC[k]}</small></div>
                <div className="bar"><i style={{ width: `${Math.min(100, v)}%`, background: color }} /></div>
                <div className="av">{Math.round(v)}</div>
                <div className="right">
                  <button className="btn sm" disabled={pts <= 0 || v >= 99} onClick={() => { const msg = spend(k); toast(msg, 'good'); }} title={`Add +1 ${ABILITY_LABELS_EN[k]}`}>+1</button>
                </div>
              </div>
            );
          })}
        </Card>

        <div className="col" style={{ gap: 14 }}>
          <Card title="Progress">
            <div className="row between small"><span className="muted">Level {p.abilityState.level}</span><span>{p.abilityState.xp} / {nextLevel} XP</span></div>
            <Bar value={p.abilityState.xp} max={nextLevel} tone="blue" />
            <p className="tiny muted" style={{ marginTop: 6 }}>Training fills the XP bar (~100 XP a day → about 10 days per bar). Filling the bar grants {seed.progression.matchXp.abilityPointsPerBar} ability points; matches add XP for wins, goals, assists and clean sheets. TS tokens convert at <b>10 TS = 1 ability point</b>. Free points: {seed.progression.freeAbilityPointsPerSeason} per season + youth growth.</p>
            <div className="row" style={{ gap: 8, marginTop: 8 }}>
              <button className="btn sm primary" disabled={save.tsTokens < TS_PER_ABILITY_POINT} onClick={() => toast(convertTs(1), save.tsTokens >= TS_PER_ABILITY_POINT ? 'good' : 'bad')}>Convert {TS_PER_ABILITY_POINT} TS → +1 ability point</button>
              {save.tsTokens >= TS_PER_ABILITY_POINT * 5 && <button className="btn sm" onClick={() => toast(convertTs(5), 'good')}>Convert all (×5)</button>}
            </div>
            <div className="divider" />
            <div className="grid g2" style={{ gap: 6 }}>
              <div className="stat-tile"><span className="l">Projected value</span><span className="n">£{expectedValue.toFixed(1)}m</span></div>
              <div className="stat-tile"><span className="l">Ballon d’Ors</span><span className="n">{p.ballonDOrs}</span></div>
            </div>
          </Card>

          <Card title="Career stats">
            <table className="table">
              <thead><tr><th></th><th className="num">Apps</th><th className="num">Goals</th><th className="num">Assists</th><th className="num">Avg</th></tr></thead>
              <tbody>
                <tr><td>This season</td><td className="num">{p.seasonApps}</td><td className="num">{p.seasonGoals}</td><td className="num">{p.seasonAssists}</td><td className="num">{p.seasonApps ? (p.ratingSum / p.apps).toFixed(2) : '—'}</td></tr>
                <tr><td>Career</td><td className="num">{p.careerApps}</td><td className="num">{p.careerGoals}</td><td className="num">{p.careerAssists}</td><td className="num">{p.apps ? (p.ratingSum / p.apps).toFixed(2) : '—'}</td></tr>
              </tbody>
            </table>
            {p.profile.position === 'GK' && <div className="small muted" style={{ marginTop: 6 }}>Clean sheets: {p.cleanSheets}</div>}
            <div className="row wrap" style={{ gap: 6, marginTop: 8 }}><Badge tone="amber">🟨 {p.yellowCards}</Badge><Badge tone="red">🟥 {p.redCards}</Badge>{p.injury && <Badge tone="red">🚑 {p.injury.type} · {p.injury.daysRemaining}d</Badge>}</div>
          </Card>

          <Card title="Contract">
            {p.contract ? (
              <div className="small">
                <div className="row between"><span className="muted">Wage</span><b>£{p.contract.wageK}k / week</b></div>
                <div className="row between"><span className="muted">Length</span><b>{p.contract.lengthYears} years (ends {p.contract.endSeason})</b></div>
                <div className="row between"><span className="muted">Goal bonus</span><b>£{p.contract.goalBonusK}k</b></div>
                <div className="row between"><span className="muted">Release clause</span><b>£{p.contract.releaseClauseM}m</b></div>
              </div>
            ) : <Empty>No contract on file.</Empty>}
            {terms && (
              <div style={{ marginTop: 10 }}>
                <div className="small muted" style={{ marginBottom: 6 }}>Your value has grown: the club will renegotiate. Expected terms — wage ≥ £{terms.minWageK}k/wk, release clause ≥ £{terms.minReleaseClauseM}m.</div>
                <button className="btn sm primary" onClick={() => { setRw(terms.wageK); setRy(terms.lengthYears); setRb(terms.goalBonusK); setRc(terms.releaseClauseM); setRs(terms.signingFeeK); setShowRenew(true); }}>Renegotiate contract</button>
              </div>
            )}
            <div className="tiny muted" style={{ marginTop: 8 }}>Starting free-point allocation: {Object.entries(p.freePointAllocation).filter(([, v]) => (v ?? 0) > 0).map(([k, v]) => `${ABILITY_LABELS_EN[k as keyof typeof ABILITY_LABELS_EN] ?? k} ${v}`).join(' · ') || '—'}</div>
          </Card>
        </div>
      </div>

      {showRenew && terms && (
        <Modal title={`Renegotiate contract — ${p.profile.name}`} onClose={() => setShowRenew(false)}>
          <p className="small muted" style={{ marginBottom: 10 }}>The agent accepts when the wage is at least £{terms.minWageK}k/week and the release clause at least £{terms.minReleaseClauseM}m (your value £{p.valueM.toFixed(1)}m, {clsName}).</p>
          <div className="grid g2">
            <div className="field"><label className="label">Wage (£k / week)</label><input className="input" type="number" value={rw} onChange={(e) => setRw(+e.target.value || 0)} /></div>
            <div className="field"><label className="label">Length (years)</label><select className="select" value={ry} onChange={(e) => setRy(+e.target.value)}>{[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
            <div className="field"><label className="label">Goal bonus (£k)</label><input className="input" type="number" value={rb} onChange={(e) => setRb(+e.target.value || 0)} /></div>
            <div className="field"><label className="label">Release clause (£m)</label><input className="input" type="number" value={rc} onChange={(e) => setRc(+e.target.value || 0)} /></div>
            <div className="field"><label className="label">Signing fee (£k)</label><input className="input" type="number" value={rs} onChange={(e) => setRs(+e.target.value || 0)} /></div>
          </div>
          <div className="row between" style={{ marginTop: 14 }}>
            <button className="btn ghost" onClick={() => setShowRenew(false)}>Cancel</button>
            <button className="btn primary" onClick={() => { const m = renewCareer({ wageK: rw, lengthYears: ry, goalBonusK: rb, releaseClauseM: rc, signingFeeK: rs }); toast(m, m.includes('Signed') ? 'good' : 'bad'); if (m.includes('Signed')) setShowRenew(false); }}>Offer new contract</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function TsShop({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  const seed = seedForSave(useGameStore((s) => s.save));
  const save = useGameStore((s) => s.save)!;
  const buyPkg = useGameStore((s) => s.buyTsPackage);
  const toast = useGameStore((s) => s.toast);
  return (
    <Card title={<>🎫 Time-Skip Token Shop <span className="right">Balance: {save.tsTokens} TS tokens</span></>}>
      <p className="tiny muted" style={{ marginBottom: 10 }}>TS tokens instantly raise a skill by +1 level (max 10). Token packages are priced in MMK / USD as real-money items per the spec (Time-Skip Token Shop); this demo checkout does not charge real money.</p>
      <div className="grid g4">
        {seed.tsShop.map((pkg) => (
          <div key={pkg.packageId} className="card tight" style={{ background: 'var(--surface-2)' }}>
            <div className="row between"><b>{pkg.name}</b>{pkg.bonus > 0 && <Badge tone="green">+{pkg.bonus} bonus</Badge>}</div>
            <div style={{ fontSize: 22, fontWeight: 900, margin: '6px 0' }}>{pkg.tsTokens} <span className="small muted">TS tokens</span></div>
            <div className="small muted">{pkg.priceMMK.toLocaleString()} MMK · ${pkg.priceUSD.toFixed(2)} USD</div>
            <button className="btn primary sm block" style={{ marginTop: 8 }} onClick={() => toast(buyPkg(pkg.packageId), 'good')}>Buy (demo)</button>
          </div>
        ))}
      </div>
    </Card>
  );
}
