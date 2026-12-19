/* ============================================================================
 * History: season-by-season record of the career (trophies, finishes, stats).
 * ========================================================================== */
import React from 'react';
import { seedForSave } from '../core/seed';
import { useGameStore } from '../state/store';
import { Badge, Card, Empty } from './common';

export default function History() {
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const h = [...save.history].reverse();
  const trophies = h.flatMap((x) => x.trophies);
  const totalGoals = h.reduce((s, x) => s + x.goals, 0);
  const totalAssists = h.reduce((s, x) => s + x.assists, 0);
  const totalApps = h.reduce((s, x) => s + x.apps, 0);

  return (
    <div className="col" style={{ gap: 14 }}>
      <div><h2 style={{ fontSize: 22 }}>History & Achievements</h2><div className="small muted">Your record across {h.length} completed season{h.length === 1 ? '' : 's'}.</div></div>
      <div className="grid g4">
        <div className="stat-tile"><span className="l">Seasons</span><span className="n">{h.length}</span><span className="t">since 2002-03</span></div>
        <div className="stat-tile"><span className="l">Trophies</span><span className="n">{trophies.length}</span><span className="t">{trophies.slice(0, 3).join(', ') || 'None yet'}</span></div>
        <div className="stat-tile"><span className="l">Goals + Assists</span><span className="n">{totalGoals + totalAssists}</span><span className="t">{totalGoals} G · {totalAssists} A</span></div>
        <div className="stat-tile"><span className="l">Appearances</span><span className="n">{totalApps}</span><span className="t">{save.player ? `Ballon d'Ors: ${save.player.ballonDOrs}` : ''}</span></div>
      </div>
      <Card title="Season by season">
        {h.length === 0 && <Empty>No completed seasons yet. Skip to the season end on the Dashboard to finish a campaign.</Empty>}
        {h.length > 0 && (
          <table className="table">
            <thead><tr><th>Season</th><th>Club</th><th>League</th><th className="num">Pos</th><th className="num">Pts</th><th className="num">Apps</th><th className="num">G</th><th className="num">A</th><th className="num">Avg</th><th>Trophies</th><th>Awards</th></tr></thead>
            <tbody>
              {h.map((x) => (
                <tr key={x.season}>
                  <td><b>{x.season}-{String((x.season + 1) % 100).padStart(2, '0')}</b></td>
                  <td>{seed.clubs.find((c) => c.id === x.clubId)?.name ?? x.clubId}</td>
                  <td>{seed.leagues.find((l) => l.id === x.leagueId)?.name ?? x.leagueId}</td>
                  <td className="num"><b>{x.leaguePosition}</b></td>
                  <td className="num">{x.leaguePoints}</td>
                  <td className="num">{x.apps}</td>
                  <td className="num">{x.goals}</td>
                  <td className="num">{x.assists}</td>
                  <td className="num">{x.avgRating ? x.avgRating.toFixed(2) : '—'}</td>
                  <td>{x.trophies.length ? x.trophies.map((t, i) => <Badge key={i} tone="amber">🏆 {t}</Badge>) : <span className="muted">—</span>}</td>
                  <td>{x.playerOfSeason ? <Badge tone="purple">Player of the Season</Badge> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
