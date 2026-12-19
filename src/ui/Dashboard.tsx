/* ============================================================================
 * Dashboard: club/player header, skip controls, next match, league snapshot,
 * career player panel, finance KPIs, latest feed, stop-trigger list.
 * ========================================================================== */
import React, { useMemo, useState } from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore, myClubId, myClub, careerAsNpc, type SkipKind } from '../state/store';
import { nextFixtureDay } from '../core/calendar';
import { calcOverall } from '../core/abilities';
import { t } from '../i18n';
import { Badge, Bar, Card, Crest, Empty, FormRow, Ovr, cls } from './common';
import type { PanelId } from './GameShell';

export default function Dashboard({ go }: { go: (p: PanelId) => void }) {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const language = useGameStore((s) => s.language);
  const skip = useGameStore((s) => s.skip);
  const lastRun = useGameStore((s) => s.lastRun);
  const [running, setRunning] = useState<SkipKind | null>(null);

  const myId = myClubId(save);
  const club = myClub(seed, save);
  const league = seed.leagues.find((l) => l.id === club?.leagueId);
  const table = save.competitions.find((c) => c.id === league?.id)?.table ?? [];
  const sorted = useMemo(() => [...table].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf), [table]);
  const myRow = table.find((r) => r.clubId === myId);
  const myPos = sorted.findIndex((r) => r.clubId === myId) + 1;

  const nextDay = nextFixtureDay(save.fixtures, save.dayIndex, myId);
  const nextFx = nextDay !== null ? save.fixtures.find((f) => f.day === nextDay && (f.homeId === myId || f.awayId === myId) && !f.played) : null;
  const oppId = nextFx ? (nextFx.homeId === myId ? nextFx.awayId : nextFx.homeId) : null;
  const opp = seed.clubs.find((c) => c.id === oppId);
  const nextComp = save.competitions.find((c) => c.id === nextFx?.competitionId);

  const p = save.player;
  const overall = p ? calcOverall(p.abilities, p.profile.position) : null;
  const cp = careerAsNpc(save);
  const avgRating = p && p.apps > 0 ? p.ratingSum / p.apps : 0;

  function doSkip(kind: SkipKind) {
    if (running) return;
    setRunning(kind);
    // let the button show its busy state for a tick, then run the engine synchronously
    setTimeout(() => {
      try { skip(kind); } finally { setRunning(null); }
    }, 20);
  }

  const leagueFixturesToday = nextFx ? [] : [];

  return (
    <div className="col" style={{ gap: 14 }}>
      {/* ---------- hero ---------- */}
      <div className="hero">
        <div className="hero-main">
          <div className="row" style={{ gap: 14, marginBottom: 10 }}>
            <Crest club={club} size={54} />
            <div className="grow">
              <div className="tiny muted" style={{ letterSpacing: '.1em', fontWeight: 800 }}>{league?.name?.toUpperCase()} · {save.mode.replace('_', ' + ').toUpperCase()}</div>
              <h2 style={{ fontSize: 24 }}>{club?.name ?? '—'}</h2>
              <div className="small muted">Season {save.season}-{String((save.season + 1) % 100).padStart(2, '0')} · {save.currentDate} · {save.seasonPhase.replace('_', ' ')}</div>
            </div>
            <div className="right">
              <div className="tiny muted">LEAGUE</div>
              <div style={{ fontSize: 30, fontWeight: 900 }}>{myPos > 0 ? `${myPos}${['st', 'nd', 'rd'][myPos - 1] ?? 'th'}` : '—'}</div>
              <div className="tiny muted">{myRow?.points ?? 0} pts · {myRow?.played ?? 0} played</div>
            </div>
          </div>

          {/* next match */}
          <div className="card tight" style={{ background: 'rgba(7,13,26,.45)', marginBottom: 12 }}>
            <div className="row between">
              <div>
                <div className="tiny muted" style={{ fontWeight: 800, letterSpacing: '.08em' }}>NEXT MATCH</div>
                {nextFx && opp ? (
                  <div className="row" style={{ gap: 8, marginTop: 4 }}>
                    <Crest club={opp} size={28} />
                    <div>
                      <div style={{ fontWeight: 800 }}>{nextFx.homeId === myId ? 'vs' : 'away @'} {opp.name}</div>
                      <div className="tiny muted">{nextComp?.name} · {nextDay === save.dayIndex + 1 ? 'TOMORROW' : `in ${nextDay! - save.dayIndex} days`} · day {nextDay} · {opp.isTopClub ? 'Top club' : `OVR ${opp.strength}`}</div>
                    </div>
                  </div>
                ) : (
                  <div className="small muted" style={{ marginTop: 4 }}>No further fixtures this season — skip to the season end.</div>
                )}
              </div>
              {nextFx && opp && (
                <div className="row" style={{ gap: 6 }}>
                  <Badge tone={opp.strength > (club?.strength ?? 0) + 3 ? 'red' : opp.strength < (club?.strength ?? 0) - 3 ? 'green' : 'amber'}>{opp.strength > (club?.strength ?? 0) + 3 ? 'Tough' : opp.strength < (club?.strength ?? 0) - 3 ? 'Favourable' : 'Even'}</Badge>
                </div>
              )}
            </div>
          </div>

          {/* skip controls */}
          <div className="label">{t('skipHint', language)}</div>
          <div className="skip-bar">
            <button className="skip-btn" disabled={!!running} onClick={() => doSkip('nextDay')}>{running === 'nextDay' ? '…' : t('nextDay', language)}<small>+1 day</small></button>
            <button className="skip-btn hot" disabled={!!running} onClick={() => doSkip('toMatch')}>{running === 'toMatch' ? '…' : t('toMatch', language)}<small>play next match</small></button>
            <button className="skip-btn" disabled={!!running} onClick={() => doSkip('week')}>{running === 'week' ? '…' : t('week', language)}<small>7 days</small></button>
            <button className="skip-btn" disabled={!!running} onClick={() => doSkip('month')}>{running === 'month' ? '…' : t('month', language)}<small>30 days</small></button>
            <button className="skip-btn" disabled={!!running} onClick={() => doSkip('seasonEnd')}>{running === 'seasonEnd' ? '…' : t('seasonEnd', language)}<small>simulate to May</small></button>
          </div>
        </div>

        {/* ---------- right: player or finance ---------- */}
        <div className="col" style={{ gap: 14 }}>
          {p ? (
            <Card title={<>⚽ {p.profile.name} <Badge tone="amber">{p.profile.position}</Badge> {save.academy?.active ? <Badge tone="blue">🎓 U19 academy</Badge> : <Badge tone={p.class === 'Legendary Class' ? 'amber' : p.class === 'World Class' ? 'purple' : p.class === 'Rising Star Class' ? 'blue' : 'green'}>{p.class || 'Rare Class'}</Badge>} </>} right={<button className="btn sm ghost" onClick={() => go('player')}>Profile →</button>}>
              <div className="row" style={{ gap: 12, marginBottom: 10 }}>
                <Ovr rating={overall ?? 60} seed={seed} />
                <div className="grow">
                  <div className="row between small"><span className="muted">Form</span><b>{p.form.toFixed(1)} / 10</b></div>
                  <Bar value={p.form * 10} tone="amber" />
                  <div className="row between small" style={{ marginTop: 4 }}><span className="muted">Fitness</span><b>{Math.round(p.fitness)}%</b></div>
                  <Bar value={p.fitness} tone={p.fitness < 60 ? 'red' : undefined} />
                </div>
              </div>
              <div className="grid g4" style={{ gap: 6 }}>
                <div className="stat-tile" style={{ padding: 8 }}><span className="l">Apps</span><span className="n" style={{ fontSize: 16 }}>{p.seasonApps}</span></div>
                <div className="stat-tile" style={{ padding: 8 }}><span className="l">Goals</span><span className="n" style={{ fontSize: 16 }}>{p.seasonGoals}</span></div>
                <div className="stat-tile" style={{ padding: 8 }}><span className="l">Assists</span><span className="n" style={{ fontSize: 16 }}>{p.seasonAssists}</span></div>
                <div className="stat-tile" style={{ padding: 8 }}><span className="l">Avg</span><span className="n" style={{ fontSize: 16 }}>{avgRating ? avgRating.toFixed(2) : '—'}</span></div>
              </div>
              {p.injury && <div className="badge red" style={{ marginTop: 8 }}>🚑 {p.injury.type} — {p.injury.daysRemaining} days out</div>}
              {save.academy?.active && (
                <div className="tiny" style={{ marginTop: 8, color: 'var(--blue)' }}>🎓 Youth academy: {save.academy.apps} apps · {save.academy.goals} G · {save.academy.assists} A — first-team call-up at 17 (OVR ≥ 62)</div>
              )}
              <div className="row between small" style={{ marginTop: 10 }}>
                <span className="muted">Level {p.abilityState.level} · {p.abilityState.availableAbilityPoints} ability pts</span>
                <span className="muted">Value £{p.valueM.toFixed(1)}m</span>
              </div>
              <Bar value={p.abilityState.xp} max={p.abilityState.xpToNextLevel} tone="blue" />
              <div className="tiny muted" style={{ marginTop: 3 }}>{p.abilityState.xp} / {p.abilityState.xpToNextLevel} XP to next level</div>
              {p.abilityState.availableAbilityPoints > 0 && (
                <button className="btn primary sm block" style={{ marginTop: 8 }} onClick={() => go('player')}>Spend {p.abilityState.availableAbilityPoints} ability point(s) →</button>
              )}
            </Card>
          ) : (
            <Card title="💰 Club finances" right={<button className="btn sm ghost" onClick={() => go('finance')}>Details →</button>}>
              {save.finance ? (
                <>
                  <div className="kpi"><span className="k">Balance</span><span className={cls('v', save.finance.balanceM >= 0 ? 'up' : 'down')}>£{save.finance.balanceM.toFixed(1)}m</span><span className="s">Transfer budget £{save.manager?.transferBudgetM.toFixed(1)}m · Wage bill £{save.finance.wageBillM.toFixed(1)}m/yr</span></div>
                  <div className="grid g2" style={{ gap: 8, marginTop: 10 }}>
                    <div className="stat-tile"><span className="l">TV money</span><span className="n">£{save.finance.tvRevenueM.toFixed(1)}m</span></div>
                    <div className="stat-tile"><span className="l">Matchday</span><span className="n">£{save.finance.ticketRevenueM.toFixed(1)}m</span></div>
                    <div className="stat-tile"><span className="l">Prize</span><span className="n">£{save.finance.prizeRevenueM.toFixed(1)}m</span></div>
                    <div className="stat-tile"><span className="l">Transfers in</span><span className="n">£{save.finance.transferRevenueM.toFixed(1)}m</span></div>
                  </div>
                </>
              ) : <Empty>No club finances in Career mode — your agent handles that.</Empty>}
            </Card>
          )}

          <Card title="Club snapshot" right={<Badge tone="blue">OVR {club?.strength ?? '—'}</Badge>}>
            <div className="grid g2" style={{ gap: 8 }}>
              <div className="stat-tile"><span className="l">Squad size</span><span className="n">{Object.values(save.npc).filter((n) => n.clubId === myId).length + (cp ? 1 : 0)}</span><span className="t">Reputation {club?.reputation ?? '—'}</span></div>
              <div className="stat-tile"><span className="l">Stadium</span><span className="n">{((club?.stadiumCapacity ?? 0) / 1000).toFixed(0)}k</span><span className="t">Ticket £{club?.ticketPrice ?? 0}</span></div>
              <div className="stat-tile"><span className="l">TS tokens</span><span className="n">🎫 {save.tsTokens}</span><span className="t"><button className="btn sm ghost" style={{ padding: '2px 0' }} onClick={() => go('skills')}>Skill upgrades →</button></span></div>
              <div className="stat-tile"><span className="l">Transfer window</span><span className="n" style={{ fontSize: 15 }}>{save.dayIndex >= 0 && save.dayIndex <= 61 ? 'Summer · open' : save.dayIndex >= 184 && save.dayIndex <= 214 ? 'Winter · open' : 'Closed'}</span><span className="t">Days 0–61 & 184–214</span></div>
            </div>
          </Card>
        </div>
      </div>

      {/* ---------- bottom row ---------- */}
      <div className="grid g3">
        {/* league snapshot */}
        <Card title={`${league?.name ?? 'League'}`} right={<button className="btn sm ghost" onClick={() => go('tables')}>Full table →</button>}>
          {sorted.length === 0 ? <Empty>No table yet.</Empty> : (
            <table className="table">
              <thead><tr><th>#</th><th>Club</th><th className="num">P</th><th className="num">Pts</th><th className="num">GD</th><th>Form</th></tr></thead>
              <tbody>
                {sorted.slice(0, 6).map((r, i) => {
                  const c = seed.clubs.find((x) => x.id === r.clubId);
                  return (
                    <tr key={r.clubId} className={r.clubId === myId ? 'me' : ''}>
                      <td>{i + 1}</td>
                      <td><span className="row" style={{ gap: 6 }}><Crest club={c} size={20} /><span className="ellipsis" style={{ maxWidth: 120 }}>{c?.name ?? r.clubId}</span></span></td>
                      <td className="num">{r.played}</td><td className="num"><b>{r.points}</b></td><td className="num">{r.gf - r.ga > 0 ? '+' : ''}{r.gf - r.ga}</td>
                      <td><FormRow form={r.form} /></td>
                    </tr>
                  );
                })}
                {myPos > 6 && (
                  <tr className="me"><td>{myPos}</td><td><span className="row" style={{ gap: 6 }}><Crest club={club} size={20} /><span>{club?.name}</span></span></td><td className="num">{myRow?.played}</td><td className="num"><b>{myRow?.points}</b></td><td className="num">{(myRow?.gf ?? 0) - (myRow?.ga ?? 0) > 0 ? '+' : ''}{(myRow?.gf ?? 0) - (myRow?.ga ?? 0)}</td><td><FormRow form={myRow?.form ?? []} /></td></tr>
                )}
              </tbody>
            </table>
          )}
        </Card>

        {/* latest feed from last skip */}
        <Card title="Latest activity" right={lastRun ? <span>{lastRun.daysSimulated} day(s) skipped</span> : null}>
          {!lastRun && <Empty>Press a skip button to advance time. Training, wages, news, social posts, transfer bids and matches are simulated every day.</Empty>}
          {lastRun && (
            <>
              {lastRun.lastDay ? (
                <div className="scroll-y" style={{ maxHeight: 250 }}>
                  {lastRun.lastDay.lines.slice(-14).map((l, i) => <div key={i} className="feed-line"><span className="d">{lastRun.lastDay!.date.slice(5)}</span><span>{l}</span></div>)}
                </div>
              ) : <Empty>Quiet days.</Empty>}
              {lastRun.matches.length > 0 && (
                <div className="col" style={{ gap: 4, marginTop: 8 }}>
                  {lastRun.matches.map((m, i) => <Badge key={i} tone={m.label.startsWith('W') ? 'green' : m.label.startsWith('L') ? 'red' : 'amber'}>{m.label}</Badge>)}
                </div>
              )}
              {lastRun.stopTriggers.length > 0 && (
                <div className="tiny muted" style={{ marginTop: 8 }}>Auto-stop: {lastRun.stopTriggers.map((x) => x.title).join(' · ')}</div>
              )}
            </>
          )}
        </Card>

        {/* news + social */}
        <Card title="Headlines" right={<button className="btn sm ghost" onClick={() => go('news')}>All news →</button>}>
          {save.news.slice(0, 5).map((n) => (
            <div key={n.id} className="news-item">
              <div className="cat" style={{ color: n.category === 'match' ? 'var(--accent)' : n.category === 'transfer' ? 'var(--amber)' : n.category === 'injury' ? 'var(--red)' : 'var(--blue)' }}>{n.category}</div>
              <h4>{n.title}</h4>
              <p className="ellipsis">{n.body}</p>
            </div>
          ))}
          {save.news.length === 0 && <Empty>No news yet.</Empty>}
        </Card>
      </div>
    </div>
  );
}
