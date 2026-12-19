/* ============================================================================
 * Game shell: sidebar navigation + topbar + routed pages + trigger modals.
 * ========================================================================== */
import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { seedForSave } from '../core/seed';
import { useGameStore, clubNameOf, myClub } from '../state/store';
import { t } from '../i18n';
import { Badge, Crest, Modal, cls } from './common';
import { InstallButton } from './InstallGuide';
import Dashboard from './Dashboard';
import Squad from './Squad';
import Lineup from './Lineup';
import PlayerPage from './PlayerPage';
import Skills from './Skills';
import Transfers from './Transfers';
import Tables from './Tables';
import News from './News';
import History from './History';
import Finance from './Finance';
import SeedPanel from './SeedPanel';
import Settings from './Settings';
import TriggerModals from './TriggerModals';

export type PanelId = 'dashboard' | 'squad' | 'lineup' | 'player' | 'skills' | 'transfers' | 'tables' | 'news' | 'history' | 'finance' | 'seed' | 'settings';

const NAV: { section: string; items: { id: PanelId; ico: string; labelKey: string }[] }[] = [
  { section: 'Matchday', items: [
    { id: 'dashboard', ico: '🏠', labelKey: 'dashboard' },
    { id: 'tables', ico: '📊', labelKey: 'tables' },
    { id: 'news', ico: '📰', labelKey: 'news' },
  ] },
  { section: 'Team', items: [
    { id: 'squad', ico: '👥', labelKey: 'squad' },
    { id: 'lineup', ico: '🧩', labelKey: 'lineup' },
    { id: 'player', ico: '⚽', labelKey: 'player' },
    { id: 'skills', ico: '✨', labelKey: 'skills' },
    { id: 'transfers', ico: '🔁', labelKey: 'transfers' },
    { id: 'finance', ico: '💰', labelKey: 'finance' },
  ] },
  { section: 'Club', items: [
    { id: 'history', ico: '🏆', labelKey: 'history' },
    { id: 'seed', ico: '🧪', labelKey: 'seed' },
    { id: 'settings', ico: '⚙️', labelKey: 'settings' },
  ] },
];

export default function GameShell() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const save = useGameStore((s) => s.save);
  const seed = seedForSave(useGameStore((s) => s.save));
  const language = useGameStore((s) => s.language);
  const status = useGameStore((s) => s.status);
  const saving = useGameStore((s) => s.saving);
  const toasts = useGameStore((s) => s.toasts);
  const dropToast = useGameStore((s) => s.dropToast);
  const setLanguage = useGameStore((s) => s.setLanguage);
  const exitToMenu = useGameStore((s) => s.exitToMenu);
  const [panel, setPanel] = useState<PanelId>((params.get('panel') as PanelId) || 'dashboard');

  useEffect(() => {
    if (!save) nav('/', { replace: true });
  }, [save, nav]);

  function go(p: PanelId) {
    setPanel(p);
    if (params.get('panel')) setParams({}, { replace: true });
  }

  if (!save) return null;
  const club = myClub(seed, save);
  const pendingOffers = save.transfers.filter((x) => x.status === 'pending' && x.direction === 'out').length;
  const myLeague = seed.leagues.find((l) => l.id === club?.leagueId);
  const leaguePos = (() => {
    const tbl = save.competitions.find((c) => c.id === myLeague?.id)?.table;
    if (!tbl) return null;
    const sorted = [...tbl].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
    const i = sorted.findIndex((r) => r.clubId === club?.id);
    return i >= 0 ? i + 1 : null;
  })();

  const panels: Record<PanelId, React.ReactNode> = {
    dashboard: <Dashboard go={go} />,
    squad: <Squad go={go} />,
    lineup: <Lineup />,
    player: <PlayerPage />,
    skills: <Skills />,
    transfers: <Transfers />,
    tables: <Tables />,
    news: <News />,
    history: <History />,
    finance: <Finance />,
    seed: <SeedPanel />,
    settings: <Settings />,
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-logo">⚽</span>
          <div><div className="brand-name">Footy Master</div><div className="brand-sub">2002–2026 · v{seed.version}</div></div>
        </div>
        {NAV.map((sec) => (
          <React.Fragment key={sec.section}>
            <div className="nav-section">{sec.section}</div>
            {sec.items.map((it) => (
              <button key={it.id} className={cls('nav-item', panel === it.id && 'active')} onClick={() => go(it.id)}>
                <span className="ico">{it.ico}</span><span>{t(it.labelKey, language)}</span>
                {it.id === 'transfers' && pendingOffers > 0 && <span className="badge red badge">{pendingOffers}</span>}
                {it.id === 'player' && save.player && save.player.abilityState.availableAbilityPoints > 0 && <span className="badge green">{save.player.abilityState.availableAbilityPoints}</span>}
              </button>
            ))}
          </React.Fragment>
        ))}
        <div className="sidebar-footer">
          <div className="row between small">
            <Badge tone={status.configured ? 'green' : 'amber'} dot>{status.configured ? 'Cloud' : 'Local'}</Badge>
            <span className="tiny muted">{saving ? 'Saving…' : 'Saved'}</span>
          </div>
          <InstallButton />
          <button className="btn sm ghost" onClick={() => { exitToMenu(); nav('/'); }}>← Main menu</button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="club-chip">
            <Crest club={club} size={36} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 14 }}>{club?.name ?? '—'}</div>
              <div className="tiny muted">{myLeague?.name ?? ''}{leaguePos ? ` · ${leaguePos}${['st', 'nd', 'rd'][leaguePos - 1] ?? 'th'} place` : ''} · {save.player ? save.player.profile.name : 'Manager'}</div>
            </div>
          </div>
          <div className="spacer" />
          <div className="row" style={{ gap: 14 }}>
            <div className="date-pill"><b>{save.currentDate}</b><span>Season {save.season}-{String((save.season + 1) % 100).padStart(2, '0')} · Day {save.dayIndex} · {save.seasonPhase.replace('_', ' ')}</span></div>
            {save.finance && <Badge tone={save.finance.balanceM >= 0 ? 'green' : 'red'}>£{save.finance.balanceM.toFixed(1)}m</Badge>}
            {save.player && <Badge tone="amber">🎫 {save.tsTokens} TS</Badge>}
            <button className="btn sm" onClick={() => setLanguage(language === 'en' ? 'my' : 'en')}>{language === 'en' ? 'မြန်မာ' : 'EN'}</button>
          </div>
        </header>
        <main className="content">{panels[panel]}</main>
      </div>

      <TriggerModals go={go} />

      <div className="toasts">
        {toasts.map((x) => (
          <div key={x.id} className={cls('toast', x.tone)} onClick={() => dropToast(x.id)}>{x.text}</div>
        ))}
      </div>
    </div>
  );
}
