/* ============================================================================
 * News & Social feed: news items by category, fan/pundit social posts,
 * and the day-skip log (what happened on each simulated day/batch).
 * ========================================================================== */
import React, { useState } from 'react';
import { useGameStore } from '../state/store';
import { Badge, Card, Empty, cls } from './common';

const CAT_COLORS: Record<string, string> = {
  match: 'var(--accent)', transfer: 'var(--amber)', injury: 'var(--red)', media: 'var(--purple)', finance: 'var(--blue)',
  academy: 'var(--pink)', season: 'var(--amber)', training: 'var(--blue)', social: 'var(--purple)', contract: 'var(--amber)', club: 'var(--accent)',
};

export default function News() {
  const save = useGameStore((s) => s.save)!;
  const [tab, setTab] = useState<'news' | 'social' | 'log'>('news');
  const [cat, setCat] = useState('all');
  const cats = ['all', ...Array.from(new Set(save.news.map((n) => n.category)))];
  const news = save.news.filter((n) => cat === 'all' || n.category === cat);

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between wrap">
        <div><h2 style={{ fontSize: 22 }}>News & Social</h2><div className="small muted">Headlines, fan reactions and the full day-skip log.</div></div>
        <div className="tabs" style={{ marginBottom: 0 }}>
          <button className={cls('tab', tab === 'news' && 'active')} onClick={() => setTab('news')}>News ({save.news.length})</button>
          <button className={cls('tab', tab === 'social' && 'active')} onClick={() => setTab('social')}>Social ({save.social.length})</button>
          <button className={cls('tab', tab === 'log' && 'active')} onClick={() => setTab('log')}>Skip log ({save.skipLog.length})</button>
        </div>
      </div>

      {tab === 'news' && (
        <>
          <div className="tabs">
            {cats.map((c) => <button key={c} className={cls('tab', cat === c && 'active')} onClick={() => setCat(c)}>{c === 'all' ? 'All' : c}</button>)}
          </div>
          <Card>
            {news.length === 0 && <Empty>No news in this category yet.</Empty>}
            {news.map((n) => (
              <div key={n.id} className="news-item">
                <div className="row between">
                  <span className="cat" style={{ color: CAT_COLORS[n.category] ?? 'var(--blue)' }}>{n.category}</span>
                  <span className="tiny muted">day {n.day}</span>
                </div>
                <h4>{n.title}</h4>
                <p>{n.body}</p>
              </div>
            ))}
          </Card>
        </>
      )}

      {tab === 'social' && (
        <div className="grid g2">
          {save.social.length === 0 && <Empty>No social posts yet — they appear as days are skipped.</Empty>}
          {save.social.map((p) => (
            <div key={p.id} className={cls('social-card', p.tone)}>
              <div className="row between">
                <span className="who">{p.author}</span>
                <span className="tiny muted">{p.kind} · day {p.day}</span>
              </div>
              <div className="txt">{p.text}</div>
              <div className="row" style={{ gap: 8 }}><Badge tone={p.tone === 'positive' ? 'green' : p.tone === 'negative' ? 'red' : 'blue'}>♥ {p.likes}</Badge><span className="tiny muted">{p.tone}</span></div>
            </div>
          ))}
        </div>
      )}

      {tab === 'log' && (
        <Card>
          {save.skipLog.length === 0 && <Empty>Nothing logged yet. Skip a day to see the log.</Empty>}
          {save.skipLog.map((e) => (
            <div key={e.id} className="news-item">
              <div className="row between">
                <span className="cat" style={{ color: e.kind === 'stop' ? 'var(--amber)' : e.kind === 'batch' ? 'var(--blue)' : 'var(--muted)' }}>{e.kind}</span>
                <span className="tiny muted">Season {e.season} · day {e.day} · {e.monthLabel}</span>
              </div>
              <h4>{e.label}</h4>
              {e.lines.slice(0, 10).map((l, i) => <div key={i} className="small muted">• {l}</div>)}
              {e.lines.length > 10 && <div className="tiny muted">… {e.lines.length - 10} more</div>}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
