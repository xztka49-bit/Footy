/* ============================================================================
 * Stop-trigger modals: match result scoreboard, post-match interview,
 * transfer bid, major injury, window deadline, season-end report.
 * ========================================================================== */
import React from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore, myClubId } from '../state/store';
import type { PanelId } from './GameShell';
import { Badge, Modal, Crest, Ovr, Empty, cls } from './common';

export default function TriggerModals({ go }: { go: (p: PanelId) => void }) {
  const save = useGameStore((s) => s.save);
  const seed = seedForSave(useGameStore((s) => s.save));
  const trigger = useGameStore((s) => s.activeTrigger);
  const lastRun = useGameStore((s) => s.lastRun);
  const dismiss = useGameStore((s) => s.dismissTrigger);
  const setTrigger = useGameStore((s) => s.setTrigger);
  const answerInterview = useGameStore((s) => s.answerInterview);
  const acceptOffer = useGameStore((s) => s.acceptOffer);
  const rejectOffer = useGameStore((s) => s.rejectOffer);
  const counter = useGameStore((s) => s.counterOfferAction);
  const acceptCareer = useGameStore((s) => s.acceptCareerOfferAction);
  const rejectCareer = useGameStore((s) => s.rejectCareerOfferAction);
  const answerRenewal = useGameStore((s) => s.answerRenewalRequest);
  const toast = useGameStore((s) => s.toast);
  const [interviewResult, setInterviewResult] = React.useState<string | null>(null);

  React.useEffect(() => { setInterviewResult(null); }, [trigger?.id]);
  if (!save || !trigger) return null;
  const myId = myClubId(save);
  const clubOf = (id: string) => seed.clubs.find((c) => c.id === id);
  const report = lastRun?.seasonReport;

  /* ---------------------------- match day ---------------------------- */
  if (trigger.kind === 'match_day') {
    const m = save.lastMatch;
    const fixture = m ? save.fixtures.find((f) => f.id === m.fixtureId) : undefined;
    const comp = save.competitions.find((c) => c.id === (m?.competitionId ?? fixture?.competitionId));
    const isResult = !!m && !!fixture?.played;
    const home = clubOf(m?.homeId ?? fixture?.homeId ?? '');
    const away = clubOf(m?.awayId ?? fixture?.awayId ?? '');
    const myIsHome = (m?.homeId ?? fixture?.homeId) === myId;
    const gf = m ? (myIsHome ? m.homeGoals : m.awayGoals) : 0;
    const ga = m ? (myIsHome ? m.awayGoals : m.homeGoals) : 0;
    const res = gf > ga ? 'W' : gf === ga ? 'D' : 'L';
    return (
      <Modal title={<span className="row">🏟️ {comp?.name ?? 'Match day'} <Badge tone={isResult ? (res === 'W' ? 'green' : res === 'D' ? 'amber' : 'red') : 'blue'}>{isResult ? (res === 'W' ? 'WIN' : res === 'D' ? 'DRAW' : 'DEFEAT') : 'UPCOMING'}</Badge></span>} onClose={dismiss}>
        <div className="scoreboard">
          <div className="row" style={{ gap: 8 }}><Crest club={home} size={34} /><span className="team">{home?.name ?? 'TBD'}</span></div>
          <div className="score">{isResult ? `${m!.homeGoals} - ${m!.awayGoals}` : 'vs'}</div>
          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}><span className="team" style={{ textAlign: 'right' }}>{away?.name ?? 'TBD'}</span><Crest club={away} size={34} /></div>
        </div>
        {m?.homePens !== undefined && <div className="center small" style={{ marginBottom: 8 }}>Penalties: {m.homePens} - {m.awayPens}</div>}
        {!isResult && <p className="small muted center" style={{ marginBottom: 8 }}>The match is tomorrow. Set your lineup & tactics before skipping the day.</p>}
        {isResult && (
          <>
            <div className="row wrap" style={{ gap: 8, marginBottom: 10 }}>
              {save.player && m!.playerRating !== undefined && (
                <>
                  <Badge tone="amber">Your rating {m!.playerRating.toFixed(1)}</Badge>
                  <Badge tone="green">{m!.playerGoals ?? 0} goals</Badge>
                  <Badge tone="blue">{m!.playerAssists ?? 0} assists</Badge>
                  {m!.playerOfMatch && <Badge tone="purple">⭐ Player of the Match</Badge>}
                </>
              )}
              <Badge>Attendance {m!.attendance.toLocaleString()}</Badge>
            </div>
            <p className="small" style={{ marginBottom: 10 }}>{m!.narrative}</p>
            <div className="events">
              {m!.events.map((e, i) => (
                <div key={i} className={cls('ev', e.type === 'goal' ? 'goal' : e.type === 'penalty_goal' ? 'pen' : e.type === 'red' ? 'red' : '')}>
                  <span className="min">{e.minute}'</span><span>{e.text}</span>
                </div>
              ))}
              {m!.events.length === 0 && <div className="muted small">No key events recorded.</div>}
            </div>
          </>
        )}
        <div className="row between" style={{ marginTop: 14 }}>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm ghost" onClick={() => { dismiss(); go('tables'); }}>View table</button>
            <button className="btn sm ghost" onClick={() => { dismiss(); go('news'); }}>Match report</button>
          </div>
          <button className="btn primary" onClick={dismiss}>{isResult ? 'Continue' : 'Got it'}</button>
        </div>
      </Modal>
    );
  }

  /* ---------------------------- interview ---------------------------- */
  if (trigger.kind === 'interview') {
    const it = save.pendingInterview;
    return (
      <Modal title={<span className="row">🎤 Post-match media <Badge tone="amber">Interview</Badge></span>} onClose={() => { if (interviewResult) dismiss(); }}>
        {!it ? <div className="empty">No interview is pending.</div> : (
          <>
            <div className="small muted" style={{ marginBottom: 4 }}>{it.outlet}</div>
            <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>“{it.question}”</p>
            {!interviewResult ? (
              <div className="col">
                {it.options.map((o) => (
                  <button key={o.id} className="btn" style={{ justifyContent: 'flex-start', textAlign: 'left', whiteSpace: 'normal', padding: '10px 12px' }} disabled={!save.player} onClick={() => { const r = answerInterview(o.id); setInterviewResult(r); toast(r, 'good'); }}>
                    <span className="col" style={{ gap: 2 }}>
                      <b>{o.label}</b>
                      <span className="small" style={{ color: 'var(--text-2)' }}>“{o.quote}”</span>
                      <span className="tiny" style={{ color: 'var(--muted)' }}>{o.effectText}</span>
                    </span>
                  </button>
                ))}
                {!save.player && <div className="empty">Interviews are only available in career modes.</div>}
              </div>
            ) : (
              <div className="col">
                <div className="card" style={{ background: 'var(--accent-soft)', borderColor: 'rgba(34,197,94,.4)' }}>{interviewResult}</div>
                <button className="btn primary" onClick={dismiss}>Continue</button>
              </div>
            )}
          </>
        )}
      </Modal>
    );
  }

  /* ---------------------------- transfer bid ---------------------------- */
  if (trigger.kind === 'transfer_offer') {
    const offer = save.transfers.find((t) => t.id === trigger.refId) ?? save.transfers.find((t) => t.status === 'pending' && t.direction === 'out');
    const player = offer ? save.npc[offer.playerId] : undefined;
    if (!offer || !player) return null;
    const buyer = clubOf(offer.toClubId);
    return (
      <Modal title={<span className="row">💼 Formal transfer bid <Badge tone="amber">Action needed</Badge></span>} onClose={dismiss}>
        <div className="row" style={{ gap: 12, marginBottom: 10 }}>
          <Ovr rating={player.rating} seed={seed} />
          <div className="grow"><div style={{ fontWeight: 800, fontSize: 15 }}>{player.name}</div><div className="small muted">{player.age} yrs · {player.position} · {player.class}</div></div>
          <div className="right"><div className="tiny muted">BID</div><div style={{ fontWeight: 900, fontSize: 22 }}>£{offer.feeM}m</div></div>
        </div>
        <p className="small" style={{ marginBottom: 8 }}>{trigger.body} {offer.note}</p>
        <div className="row wrap small muted" style={{ gap: 8, marginBottom: 10 }}>
          <Badge tone="blue">Buyer: {buyer?.name}</Badge>
          <Badge>Wage £{offer.wageK}k/wk</Badge><Badge>{offer.lengthYears} yr contract</Badge><Badge>Agent fee £{offer.agentFeeM}m</Badge><Badge>Expires day {offer.expiresDay}</Badge>
        </div>
        <div className="row between">
          <button className="btn danger" onClick={() => { toast(rejectOffer(offer.id), 'info'); dismiss(); }}>Reject</button>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn amber" onClick={() => { const m = counter(offer.id); toast(m, m.includes('improved') ? 'good' : 'info'); if (!m.includes('improved')) dismiss(); }}>Counter +15%</button>
            <button className="btn primary" onClick={() => { toast(acceptOffer(offer.id), 'good'); dismiss(); }}>Accept £{offer.feeM}m</button>
          </div>
        </div>
      </Modal>
    );
  }

  /* ---------------------------- career offer (agent) ---------------------------- */
  if (trigger.kind === 'agent_offer' || trigger.kind === 'career_offer') {
    const all = (save.careerOffers ?? []).filter((o) => o.status === 'pending');
    const offer = all.find((o) => o.id === trigger.refId) ?? all[0];
    const p = save.player;
    if (!p) return null;
    const ovr = Math.round(Object.values(p.abilities).reduce((a, b) => a + b, 0) / Object.keys(p.abilities).length);
    const list = trigger.kind === 'career_offer' ? all : offer ? [offer] : [];
    return (
      <Modal wide title={<span className="row">💼 {trigger.kind === 'career_offer' ? `Agent offers for ${p.profile.name}` : `Agent offer: ${clubOf(offer?.toClubId ?? '')?.name ?? 'Club'}`} <Badge tone="amber">Action needed</Badge></span>} onClose={dismiss}>
        <div className="row" style={{ gap: 12, marginBottom: 10 }}>
          <Ovr rating={ovr} seed={seed} />
          <div className="grow">
            <div style={{ fontWeight: 800, fontSize: 15 }}>{p.profile.name} <span className="tiny muted">{p.class ?? ''}</span></div>
            <div className="small muted">{p.profile.age} yrs · {p.profile.position} · value £{p.valueM.toFixed(1)}m · wage £{p.contract?.wageK ?? 0}k/wk · agent {seed.agents.find((a) => a.id === save.agent?.agentId)?.name ?? '—'}</div>
          </div>
        </div>
        <p className="small muted" style={{ marginBottom: 10 }}>{trigger.body}</p>
        {list.length === 0 && <Empty>This offer is no longer available.</Empty>}
        <div className="col" style={{ gap: 8 }}>
          {list.map((o) => {
            const buyer = clubOf(o.toClubId);
            return (
              <div key={o.id} className="card tight" style={{ background: 'var(--surface-2)' }}>
                <div className="row between wrap" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 10 }}>
                    <Crest club={buyer} size={30} />
                    <div>
                      <div style={{ fontWeight: 800 }}>{buyer?.name ?? o.toClubId} <Badge tone={buyer?.isTopClub ? 'amber' : 'blue'}>{buyer?.leagueId}</Badge></div>
                      <div className="small muted">£{o.wageK}k/wk · {o.lengthYears} yr contract · goal bonus £{o.goalBonusK}k · release £{o.releaseClauseM}m</div>
                    </div>
                  </div>
                  <div className="right"><div className="tiny muted">FEE</div><div style={{ fontSize: 22, fontWeight: 900 }}>£{o.feeM}m</div></div>
                </div>
                <div className="row between" style={{ marginTop: 8 }}>
                  <button className="btn danger sm" onClick={() => { toast(rejectCareer(o.id), 'info'); }}>Reject</button>
                  <button className="btn primary sm" onClick={() => { const m = acceptCareer(o.id); toast(m, 'good'); if (list.length <= 1) dismiss(); }}>Accept & sign for {buyer?.name ?? 'club'}</button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="row between" style={{ marginTop: 12 }}>
          <button className="btn sm ghost" onClick={() => { dismiss(); go('transfers'); }}>Open Transfers</button>
          <button className="btn primary" onClick={dismiss}>Continue</button>
        </div>
      </Modal>
    );
  }

  /* ---------------------------- promotion / intro ---------------------------- */
  if (trigger.kind === 'promotion') {
    return (
      <Modal title={<span className="row">⬆️ {trigger.title}</span>} onClose={dismiss}>
        <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>{trigger.title}</p>
        <p className="small muted" style={{ marginBottom: 12 }}>{trigger.body}</p>
        <button className="btn primary" onClick={dismiss}>Continue</button>
      </Modal>
    );
  }

  /* ---------------------------- renewal request (club modes) ---------------------------- */
  if (trigger.kind === 'contract' && trigger.refId === 'renewal' && save.agent?.renewalRequest) {
    const rq = save.agent.renewalRequest;
    return (
      <Modal title={<span className="row">📝 Renegotiation requested <Badge tone="amber">Agent</Badge></span>} onClose={dismiss}>
        <p className="small" style={{ marginBottom: 10 }}>{rq.reason}</p>
        <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
          <Badge tone="amber">Wage £{rq.wageK}k/wk</Badge><Badge>{rq.lengthYears} years</Badge><Badge>Goal bonus £{rq.goalBonusK}k</Badge><Badge tone="blue">Release £{rq.releaseClauseM}m</Badge><Badge>Signing fee £{rq.signingFeeK}k</Badge>
        </div>
        <div className="row between">
          <button className="btn danger" onClick={() => { toast(answerRenewal(false), 'info'); dismiss(); }}>Decline</button>
          <button className="btn primary" onClick={() => { const m = answerRenewal(true); toast(m, 'good'); dismiss(); }}>Accept new terms</button>
        </div>
      </Modal>
    );
  }

  /* ---------------------------- major injury ---------------------------- */
  if (trigger.kind === 'major_injury') {
    const inj = save.player?.injury;
    return (
      <Modal title={<span className="row">🚑 Major injury <Badge tone="red">Out injured</Badge></span>} onClose={dismiss}>
        <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>{trigger.title}</p>
        <p className="small muted" style={{ marginBottom: 10 }}>{trigger.body}</p>
        {inj && (
          <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
            <Badge tone="red">{inj.type}</Badge><Badge tone="amber">{inj.daysRemaining} days remaining</Badge><Badge>{inj.severity}</Badge>
          </div>
        )}
        <p className="small muted" style={{ marginBottom: 12 }}>While injured: no training points, no match involvement, reduced fitness. Your squad will cover your position — use the time to plan in the Skills and Player tabs.</p>
        <button className="btn primary" onClick={dismiss}>Continue</button>
      </Modal>
    );
  }

  /* ---------------------------- window deadline ---------------------------- */
  if (trigger.kind === 'window') {
    return (
      <Modal title={<span className="row">⏰ {trigger.title}</span>} onClose={dismiss}>
        <p className="small muted" style={{ marginBottom: 12 }}>{trigger.body} Any pending offers will expire after today; new AI bids stop until the window reopens.</p>
        <div className="row between">
          <button className="btn" onClick={() => { dismiss(); go('transfers'); }}>Open Transfers</button>
          <button className="btn primary" onClick={dismiss}>Continue</button>
        </div>
      </Modal>
    );
  }

  /* ---------------------------- new debut ---------------------------- */
  if (trigger.kind === 'new_debut') {
    const ids = save.newDebutIds ?? [];
    const debutants = ids.map((id) => save.npc[id]).filter(Boolean);
    return (
      <Modal wide title={<span className="row">🌟 {trigger.title} <Badge tone="amber">NEW DEBUT</Badge></span>} onClose={dismiss}>
        <p className="small muted" style={{ marginBottom: 10 }}>A new generation enters the league this season. These players make their first appearance — watch them in the squad and transfer lists.</p>
        {debutants.length === 0 && <Empty>{trigger.body}</Empty>}
        <div className="col" style={{ gap: 4, maxHeight: 340, overflowY: 'auto' }}>
          {debutants.map((n) => {
            const c = clubOf(n.clubId);
            return (
              <div key={n.id} className="row between" style={{ gap: 8, padding: '5px 0', borderBottom: '1px dashed var(--border)' }}>
                <div className="row" style={{ gap: 8 }}>
                  <Crest club={c} size={24} />
                  <div className="col" style={{ gap: 1 }}>
                    <span className="small"><b>{n.name}</b> <Badge tone="amber">NEW DEBUT</Badge></span>
                    <span className="tiny muted">{n.position} · {n.age} yrs · {c?.name ?? n.leagueId} · {n.class}</span>
                  </div>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <span className="small">OVR <b>{n.rating}</b></span>
                  <span className="tiny muted">pot {n.potential}</span>
                  <span className="small">£{n.valueM.toFixed(1)}m</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="row between" style={{ marginTop: 12 }}>
          <button className="btn sm ghost" onClick={() => { dismiss(); go('transfers'); }}>Open Transfers</button>
          <button className="btn primary" onClick={dismiss}>Continue</button>
        </div>
      </Modal>
    );
  }

  /* ---------------------------- season end ---------------------------- */
  if (trigger.kind === 'season_end') {
    return (
      <Modal wide title={<span className="row">🏆 {trigger.title}</span>} onClose={dismiss}>
        {report ? (
          <>
            <div className="grid g4" style={{ marginBottom: 12 }}>
              <div className="stat-tile"><span className="l">League finish</span><span className="n">{report.leaguePosition}{['st', 'nd', 'rd'][report.leaguePosition - 1] ?? 'th'}</span><span className="t">{report.leaguePoints} pts</span></div>
              <div className="stat-tile"><span className="l">Trophies</span><span className="n">{report.trophies.length}</span><span className="t">{report.trophies.join(', ') || 'None this season'}</span></div>
              {report.finance && <div className="stat-tile"><span className="l">Revenue</span><span className="n">£{report.finance.totalM.toFixed(1)}m</span><span className="t">TV £{report.finance.tvM.toFixed(1)}m · Prize £{report.finance.prizeM.toFixed(1)}m · Shirts £{report.finance.jerseyM.toFixed(1)}m · Sponsor £{(report.finance.sponsorM ?? 0).toFixed(1)}m · Live TV £{(report.finance.tvLiveM ?? 0).toFixed(1)}m · Market £{(report.finance.marketM ?? 0).toFixed(1)}m</span></div>}
              {report.player && <div className="stat-tile"><span className="l">Your season</span><span className="n">{report.player.goals} G · {report.player.assists} A</span><span className="t">{report.player.apps} apps · avg {report.player.avgRating.toFixed(2)}</span></div>}
            </div>
            <div className="grid g2">
              <div className="col" style={{ gap: 6 }}>
                {report.headlines.map((h, i) => <div key={i} className="small">• {h}</div>)}
                {report.promotion && <Badge tone="green">⬆ Promoted!</Badge>}
                {report.relegated && <Badge tone="red">⬇ Relegated</Badge>}
                {report.player?.awards.length ? <div className="row wrap" style={{ gap: 6 }}>{report.player.awards.map((a, i) => <Badge key={i} tone="amber">🏅 {a}</Badge>)}</div> : null}
                {report.youthPromoted.length > 0 && <div className="small"><b>Youth graduates:</b> {report.youthPromoted.join(', ')}</div>}
              </div>
              <div className="col" style={{ gap: 4 }}>
                <div className="label">NPC growth highlights</div>
                {report.npcGrowth.slice(0, 7).map((g, i) => (
                  <div key={i} className="row between small"><span>{g.name} <span className="muted">({g.age})</span></span><span className={g.delta >= 0 ? 'badge green' : 'badge red'}>{g.delta >= 0 ? `+${g.delta}` : g.delta} → {g.rating}</span></div>
                ))}
                {report.npcGrowth.length === 0 && <span className="muted small">No notable growth this year.</span>}
              </div>
            </div>
          </>
        ) : <p className="small muted">{trigger.body}</p>}
        <div className="row between" style={{ marginTop: 14 }}>
          <button className="btn sm ghost" onClick={() => { dismiss(); go('history'); }}>Season history</button>
          <button className="btn primary lg" onClick={dismiss}>Start season {save.season}-{String((save.season + 1) % 100).padStart(2, '0')} →</button>
        </div>
      </Modal>
    );
  }

  /* ---------------------------- contract / generic ---------------------------- */
  return (
    <Modal title={trigger.title} onClose={dismiss}>
      <p className="small muted" style={{ marginBottom: 12 }}>{trigger.body}</p>
      <div className="row between">
        <button className="btn" onClick={() => { dismiss(); go('transfers'); }}>Open Transfers</button>
        <button className="btn primary" onClick={dismiss}>Continue</button>
      </div>
    </Modal>
  );
}
