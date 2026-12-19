/* ============================================================================
 * Tables & fixtures: league tables (all 10 leagues across two tiers), European competitions,
 * domestic cups, and a fixture list for the managed club.
 * ========================================================================== */
import React, { useMemo, useState } from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore, myClubId } from '../state/store';
import { fmtDateShort } from '../core/util';
import { Badge, Card, Crest, Empty, FormRow, cls } from './common';

type Tab = 'table' | 'europe' | 'cups' | 'fixtures';

export default function Tables() {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const myId = myClubId(save);
  const myClub = seed.clubs.find((c) => c.id === myId);
  const [tab, setTab] = useState<Tab>('table');
  const [compId, setCompId] = useState<string>(myClub?.leagueId ?? 'PL');

  const comp = save.competitions.find((c) => c.id === compId);
  const table = comp?.table ? [...comp.table].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf) : [];
  const leagues = seed.leagues;
  const europe = save.competitions.filter((c) => c.type === 'european');
  const cups = save.competitions.filter((c) => c.type === 'cup');
  const myFixtures = useMemo(() => save.fixtures.filter((f) => f.homeId === myId || f.awayId === myId).sort((a, b) => a.day - b.day), [save.fixtures, myId]);

  function clubName(id: string) {
    const hit = seed.clubs.find((c) => c.id === id);
    if (hit) return hit.name;
    if (id === 'TBD') return 'TBD';
    // generated lower-division clubs that fill historical league sizes (e.g. L1_P1) / cup minnows
    const promo = /^([A-Z0-9]+)_P(\d+)$/.exec(id);
    if (promo) return `${seed.leagues.find((l) => l.id === promo[1])?.name ?? promo[1]} promoted #${promo[2]}`;
    if (id.startsWith('cup_')) return 'Lower-league side';
    return id;
  }

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between wrap">
        <h2 style={{ fontSize: 22 }}>Tables & Fixtures</h2>
        <div className="tabs" style={{ marginBottom: 0 }}>
          <button className={cls('tab', tab === 'table' && 'active')} onClick={() => setTab('table')}>League tables</button>
          <button className={cls('tab', tab === 'europe' && 'active')} onClick={() => setTab('europe')}>Europe ({europe.length})</button>
          <button className={cls('tab', tab === 'cups' && 'active')} onClick={() => setTab('cups')}>Cups ({cups.length})</button>
          <button className={cls('tab', tab === 'fixtures' && 'active')} onClick={() => setTab('fixtures')}>My fixtures</button>
        </div>
      </div>

      {tab === 'table' && (
        <>
          <div className="tabs" style={{ flexWrap: 'wrap' }}>
            {leagues.filter((l) => (l.tier ?? 1) === 1).map((l) => <button key={l.id} className={cls('tab', compId === l.id && 'active')} onClick={() => setCompId(l.id)}>{l.name} {l.id === myClub?.leagueId ? '★' : ''}</button>)}
          </div>
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <Badge tone="blue">Tier 2</Badge>
            <div className="tabs" style={{ flexWrap: 'wrap' }}>
              {leagues.filter((l) => (l.tier ?? 1) === 2).map((l) => <button key={l.id} className={cls('tab', compId === l.id && 'active')} onClick={() => setCompId(l.id)}>{l.name} {l.id === myClub?.leagueId ? '★' : ''}</button>)}
            </div>
          </div>
          <Card title={`${comp?.name ?? ''} ${comp?.name ? `— Season ${save.season}-${String((save.season + 1) % 100).padStart(2, '0')}` : ''}`} right={<span>{leagues.find((l) => l.id === compId)?.country} · {table.length} teams · relegation: {leagues.find((l) => l.id === compId)?.relegationNote}</span>}>
            {table.length === 0 ? <Empty>No table for this competition yet.</Empty> : (
              <table className="table">
                <thead><tr><th>#</th><th>Club</th><th className="num">P</th><th className="num">W</th><th className="num">D</th><th className="num">L</th><th className="num">GF</th><th className="num">GA</th><th className="num">GD</th><th className="num">Pts</th><th>Form</th></tr></thead>
                <tbody>
                  {table.map((r, i) => {
                    const c = seed.clubs.find((x) => x.id === r.clubId);
                    const rel = i >= table.length - (leagues.find((l) => l.id === compId)?.relegation ?? 0);
                    const eu = (leagues.find((l) => l.id === compId)?.tier ?? 1) === 1 && i < 4;
                    return (
                      <tr key={r.clubId} className={cls(r.clubId === myId && 'me')}>
                        <td><span className="row" style={{ gap: 4 }}><span style={{ width: 3, height: 16, borderRadius: 2, background: eu ? 'var(--accent)' : rel ? 'var(--red)' : 'transparent' }} />{i + 1}</span></td>
                        <td><span className="row" style={{ gap: 6 }}><Crest club={c} size={20} /><b>{c?.name ?? r.clubId}</b>{r.clubId === myId && <Badge tone="green">YOU</Badge>}</span></td>
                        <td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.drawn}</td><td className="num">{r.lost}</td>
                        <td className="num">{r.gf}</td><td className="num">{r.ga}</td><td className="num">{r.gf - r.ga > 0 ? '+' : ''}{r.gf - r.ga}</td><td className="num"><b>{r.points}</b></td>
                        <td><FormRow form={r.form} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <div className="tiny muted" style={{ marginTop: 8 }}>Green bar: Champions League places (tier 1 only) · Red bar: relegation zone. Tier 1 bottom clubs are relegated to their feeder league; tier 2 top clubs are promoted to their partner league. League sizes follow the historical format for {save.season}: Serie A 18 teams until 2004, Ligue 1 20 teams from 2023.</div>
          </Card>
        </>
      )}

      {tab === 'europe' && (
        <div className="grid g2">
          {europe.map((c) => {
            const t = c.table ? [...c.table].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga)) : [];
            const ko = c.fixtures.filter((f) => f.round >= 9 || (c.id === 'UEL' && f.round >= 7)).sort((a, b) => a.day - b.day);
            return (
              <Card key={c.id} title={<>{c.name} <Badge tone="blue">{c.stage.replace(/_/g, ' ')}</Badge></>} right={c.winnerClubId ? <Badge tone="amber">🏆 {clubName(c.winnerClubId)}</Badge> : <span>Matchday {Math.max(0, ...c.fixtures.filter((f) => f.played && f.round <= 8).map((f) => f.round))}</span>}>
                {t.length > 0 && (
                  <div className="scroll-y" style={{ maxHeight: 280, marginBottom: 10 }}>
                    <table className="table">
                      <thead><tr><th>#</th><th>Club</th><th className="num">P</th><th className="num">GD</th><th className="num">Pts</th></tr></thead>
                      <tbody>
                        {t.slice(0, 12).map((r, i) => (
                          <tr key={r.clubId} className={r.clubId === myId ? 'me' : ''}><td>{i + 1}</td><td><span className="row" style={{ gap: 6 }}><Crest club={seed.clubs.find((x) => x.id === r.clubId)} size={18} /><span>{clubName(r.clubId)}</span></span></td><td className="num">{r.played}</td><td className="num">{r.gf - r.ga}</td><td className="num"><b>{r.points}</b></td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="label">Knockout results</div>
                {ko.length === 0 ? <div className="small muted">Knockout rounds begin in February.</div> : ko.filter((f) => f.played).slice(-8).map((f) => (
                  <div key={f.id} className="row between small" style={{ padding: '3px 0' }}><span className="muted">R{f.round} · {fmtDateShort(save.currentDate)}</span><span>{clubName(f.homeId)} <b>{f.homeGoals}-{f.awayGoals}</b> {clubName(f.awayId)}{f.homePens !== undefined ? ` (${f.homePens}-${f.awayPens} pens)` : ''}</span></div>
                ))}
              </Card>
            );
          })}
          {europe.length === 0 && <Empty>No European competitions this season.</Empty>}
        </div>
      )}

      {tab === 'cups' && (
        <div className="grid g2">
          {cups.map((c) => {
            const played = c.fixtures.filter((f) => f.played);
            const final = c.fixtures.find((f) => f.round === 6);
            const mine = c.fixtures.filter((f) => (f.homeId === myId || f.awayId === myId)).sort((a, b) => a.day - b.day);
            return (
              <Card key={c.id} title={<>{c.name} <Badge>{c.stage.replace(/_/g, ' ')}</Badge></>} right={c.winnerClubId ? <Badge tone="amber">🏆 {clubName(c.winnerClubId)}</Badge> : <span>{played.length} ties played</span>}>
                {mine.length > 0 ? mine.map((f) => (
                  <div key={f.id} className="row between small" style={{ padding: '3px 0' }}>
                    <span className="muted">R{f.round} · day {f.day}</span>
                    <span>{clubName(f.homeId)} {f.played ? <b>{f.homeGoals}-{f.awayGoals}{f.homePens !== undefined ? ` (${f.homePens}-${f.awayPens})` : ''}</b> : 'vs'} {clubName(f.awayId)}</span>
                  </div>
                )) : <div className="small muted">Your club is not in this competition.</div>}
                {final && final.played && <div className="small" style={{ marginTop: 8 }}>Final: {clubName(final.homeId)} {final.homeGoals}-{final.awayGoals} {clubName(final.awayId)}</div>}
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'fixtures' && (
        <Card title={`${myClub?.name} — ${save.season}-${String((save.season + 1) % 100).padStart(2, '0')} fixtures`} right={<span>{myFixtures.filter((f) => f.played).length} played · {myFixtures.filter((f) => !f.played).length} to come</span>}>
          <table className="table">
            <thead><tr><th>Day</th><th>Comp</th><th>Round</th><th>Match</th><th className="num">Result</th><th></th></tr></thead>
            <tbody>
              {myFixtures.map((f) => {
                const home = f.homeId === myId;
                const opp = clubName(home ? f.awayId : f.homeId);
                const compName = save.competitions.find((c) => c.id === f.competitionId)?.name ?? f.competitionId;
                const gf = home ? f.homeGoals : f.awayGoals; const ga = home ? f.awayGoals : f.homeGoals;
                const res = f.played ? (gf! > ga! ? 'W' : gf === ga ? 'D' : 'L') : null;
                const isNext = !f.played && f.day >= save.dayIndex;
                return (
                  <tr key={f.id} className={cls(isNext && 'me')}>
                    <td className="mono small">{f.day}</td><td className="small">{compName}</td><td className="small muted">R{f.round}</td>
                    <td><span className="row" style={{ gap: 6 }}><Crest club={seed.clubs.find((c) => c.id === (home ? f.awayId : f.homeId))} size={18} /><span>{home ? 'vs' : '@'} <b>{opp}</b></span>{isNext && <Badge tone="green">NEXT</Badge>}</span></td>
                    <td className="num">{f.played ? <Badge tone={res === 'W' ? 'green' : res === 'D' ? 'amber' : 'red'}>{gf}-{ga}{f.homePens !== undefined ? ` (${home ? f.homePens : f.awayPens}-${home ? f.awayPens : f.homePens}p)` : ''}</Badge> : '—'}</td>
                    <td>{res && <Badge>{res}</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {myFixtures.length === 0 && <Empty>No fixtures yet.</Empty>}
        </Card>
      )}
    </div>
  );
}
