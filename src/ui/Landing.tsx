/* ============================================================================
 * Landing page: hero, mode selection (Career / Club / Career Club), player
 * profile with Free Point 80 allocator, club picker, save slots, Firebase
 * sign-in status, language toggle.
 * ========================================================================== */
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { seedForSave } from '../core/seed';
import { useGameStore, allocateFor, clubNameOf } from '../state/store';
import { modeDescription, FORMATIONS_LIST } from '../core/newGame';
import { ALL_ABILITIES, ABILITY_LABELS_EN, NATIONALITIES, POSITION_GROUPS } from '../core/constants';
import { calcOverall } from '../core/abilities';
import { buildCareerAbilities } from '../core/newGame';
import { RNG } from '../core/util';
import { abilityLabel, t } from '../i18n';
import { Badge, Card, Crest, Ovr, Modal, cls } from './common';
import { InstallButton } from './InstallGuide';
import { isAuthUnavailable, isAnonymousDisabled } from '../firebase/client';
import type { AbilityKey, GameMode, Position, SeedData } from '../core/types';

const MODE_ICONS: Record<GameMode, string> = { career: '⚽', club: '🛡️', career_club: '⭐' };

export default function Landing() {
  const nav = useNavigate();
  const seed = seedForSave(useGameStore((s) => s.save));
  const status = useGameStore((s) => s.status);
  const user = useGameStore((s) => s.user);
  const slots = useGameStore((s) => s.slots);
  const save = useGameStore((s) => s.save);
  const language = useGameStore((s) => s.language);
  const newGame = useGameStore((s) => s.newGame);
  const loadSave = useGameStore((s) => s.loadSave);
  const deleteSave = useGameStore((s) => s.deleteSave);
  const toast = useGameStore((s) => s.toast);
  const setLanguage = useGameStore((s) => s.setLanguage);
  const signInGoogle = useGameStore((s) => s.signInGoogle);

  const [mode, setMode] = useState<GameMode>('career_club');
  const [showNew, setShowNew] = useState(false);
  const [showLoad, setShowLoad] = useState(false);
  const [busy, setBusy] = useState(false);

  // profile form
  const [name, setName] = useState('Alex Striker');
  const [nationality, setNationality] = useState('England');
  const [age, setAge] = useState(16);
  const [heightCm, setHeightCm] = useState(180);
  const [weightKg, setWeightKg] = useState(74);
  const [foot, setFoot] = useState<'Left' | 'Right' | 'Both'>('Right');
  const [jersey, setJersey] = useState(9);
  const [position, setPosition] = useState<Position>('ST');
  const [leagueId, setLeagueId] = useState('PL');
  const [clubId, setClubId] = useState<string>(() => seed.clubs.find((c) => c.leagueId === 'PL' && !c.isGenerated)?.id ?? seed.clubs[0].id);
  const [customName, setCustomName] = useState('FC Phoenix');
  const [alloc, setAlloc] = useState<Partial<Record<AbilityKey, number>>>(() => allocateFor('ST').allocation);

  const clubs = useMemo(() => seed.clubs.filter((c) => c.leagueId === leagueId).sort((a, b) => b.strength - a.strength), [seed, leagueId]);
  const allocTotal = Object.values(alloc).reduce((s, v) => s + (v ?? 0), 0);
  const remaining = 80 - allocTotal;

  function pickPosition(p: Position) {
    setPosition(p);
    setAlloc(allocateFor(p).allocation);
  }
  function changeAlloc(k: AbilityKey, delta: number) {
    setAlloc((prev) => {
      const cur = prev[k] ?? 0;
      const next = Math.max(0, Math.min(40, cur + delta));
      const total = Object.entries(prev).reduce((s, [kk, v]) => s + (kk === k ? 0 : (v ?? 0)), 0);
      if (delta > 0 && total + next > 80) return prev;
      return { ...prev, [k]: next };
    });
  }
  function resetAlloc() { setAlloc(allocateFor(position).allocation); }

  const previewRating = useMemo(() => {
    if (mode === 'club') return null;
    const ab = buildCareerAbilities(position, new RNG(42), alloc);
    return calcOverall(ab, position);
  }, [mode, position, alloc]);

  function openNew(m: GameMode) {
    setMode(m);
    setShowNew(true);
  }

  async function start() {
    if (busy) return;
    setBusy(true);
    try {
      if ((mode === 'career' || mode === 'career_club') && !name.trim()) { toast('Enter a player name.', 'bad'); setBusy(false); return; }
      if (remaining !== 0 && (mode === 'career' || mode === 'career_club')) { toast(`Allocate all 80 free points first (${remaining} remaining).`, 'bad'); setBusy(false); return; }
      const s = await newGame({
        mode,
        clubId,
        player: mode === 'club' ? undefined : { name: name.trim(), nationality, age, heightCm, weightKg, preferredFoot: foot, jerseyNumber: jersey, position },
        allocation: mode === 'club' ? undefined : alloc,
        customClub: mode === 'career_club' && customName.trim() ? { name: customName.trim(), leagueId } : undefined,
      });
      toast(`Welcome, ${s.player?.profile.name ?? 'gaffer'}!`, 'good');
      nav('/game');
    } catch (e: any) {
      toast(`Could not start: ${e?.message ?? e}`, 'bad');
    } finally { setBusy(false); }
  }

  const myClubName = save ? clubNameOf(seed, save) : '';

  return (
    <div className="landing">
      <div className="landing-hero">
        <div className="row" style={{ justifyContent: 'center', gap: 10, marginBottom: 10 }}>
          <span className="brand-logo">⚽</span>
          <Badge tone={status.configured ? 'green' : 'amber'} dot>{status.configured ? t('online', language) : t('offline', language)}</Badge>
          <button className="btn sm ghost" onClick={() => setLanguage(language === 'en' ? 'my' : 'en')}>{language === 'en' ? 'မြန်မာ' : 'English'}</button>
          <InstallButton />
        </div>
        <h1>European Football Simulator</h1>
        <p>
          2002 → 2026. {seed.meta.totalPlayers} players · {seed.clubs.length} clubs · {seed.leagues.length} leagues in two tiers · 30 skills · {seed.agents.length} agents.
          {status.configured
            ? user
              ? ` Cloud saves: ${user.isAnonymous ? 'guest account' : user.email ?? user.displayName ?? 'signed in'} · project ${status.projectId}`
              : (isAuthUnavailable() || isAnonymousDisabled())
                ? ' Cloud connected — sign in to sync saves across devices.'
                : ' Cloud saves: connecting…'
            : ' Running in local mode (saves stay in this browser).'}
        </p>
        {!status.configured && status.reason && status.reason !== 'not initialised' && (
          <p className="tiny muted" style={{ marginTop: 4 }}>
            {status.reason} Cloud saves unlock automatically once Authentication is enabled for the project — no code changes needed.
          </p>
        )}
        {status.configured && !user && (
          <div className="col center" style={{ gap: 8, marginTop: 10 }}>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn sm" onClick={async () => toast(await signInGoogle(), 'info')}>Sign in with Google</button>
              <button className="btn sm ghost" onClick={() => nav('/game?panel=settings')}>Sign in with email →</button>
            </div>
            <div className="tiny muted">Anonymous guest sign-in is turned off on this project — use Google or email to enable cloud saves. Local saves keep working either way.</div>
          </div>
        )}
      </div>

      <div className="landing-body col" style={{ gap: 18 }}>
        {/* continue */}
        {save && (
          <Card className="row between" >
            <div className="row" style={{ gap: 12 }}>
              <Crest club={seed.clubs.find((c) => c.id === (save.manager?.clubId ?? save.player?.clubId))} size={42} />
              <div>
                <div className="tiny muted">CONTINUE SAVE</div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>{save.player?.profile.name ?? 'Manager'} — {myClubName}</div>
                <div className="small muted">Season {save.season}-{String((save.season + 1) % 100).padStart(2, '0')} · Day {save.dayIndex} · {save.currentDate}</div>
              </div>
            </div>
            <button className="btn primary lg" onClick={() => nav('/game')}>Continue →</button>
          </Card>
        )}

        {/* modes */}
        <div className="grid g3">
          {(['career', 'club', 'career_club'] as GameMode[]).map((m) => (
            <button key={m} className="mode-card" onClick={() => openNew(m)}>
              <div className="m-ico">{MODE_ICONS[m]}</div>
              <h3>{t(m === 'career' ? 'modeCareer' : m === 'club' ? 'modeClub' : 'modeCareerClub', language)}</h3>
              <p>{modeDescription(m)}</p>
              <span className="badge green" style={{ width: 'fit-content', marginTop: 4 }}>Start →</span>
            </button>
          ))}
        </div>

        <div className="grid g3">
          <Card title="Save slots" right={<button className="btn sm" onClick={() => setShowLoad(true)}>All saves ({slots.length})</button>}>
            {slots.length === 0 && <div className="muted small">No saves yet. Pick a mode above to start your first career.</div>}
            {slots.slice(0, 4).map((s) => (
              <div key={s.id} className="row between" style={{ padding: '7px 0', borderBottom: '1px dashed var(--border)' }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{s.playerName} · {s.clubName}</div>
                  <div className="tiny muted">{s.mode.replace('_', ' + ')} · {s.season}-{String((s.season + 1) % 100).padStart(2, '0')} · day {s.day}</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn sm primary" onClick={async () => { if (await loadSave(s.id)) nav('/game'); }}>Load</button>
                  <button className="btn sm danger" onClick={() => { if (confirm('Delete this save?')) void deleteSave(s.id); }}>✕</button>
                </div>
              </div>
            ))}
          </Card>
          <Card title="Data & seed">
            <div className="row wrap" style={{ gap: 8 }}>
              <Badge tone="blue">Seed v{seed.version}</Badge>
              <Badge tone="green">{seed.players.length} players</Badge>
              <Badge tone="purple">{seed.clubs.length} clubs</Badge>
              <Badge tone="amber">{seed.audit.fixes.length} OCR fixes</Badge>
            </div>
            <p className="small muted" style={{ marginTop: 10 }}>
              {seed.audit.manualChecklist.length} manual cleanup items flagged in the audit. Open the Seed & Data panel inside the game to review fixes, run the Firestore seeder and check the checklist.
            </p>
            <button className="btn sm" style={{ marginTop: 10 }} onClick={() => nav('/game?panel=seed')}>Open Seed & Data</button>
          </Card>
          <Card title="Firebase">
            <div className="small">
              <div className="row between"><span className="muted">Mode</span><b>{status.configured ? 'Cloud (Firestore)' : 'Local (localStorage)'}</b></div>
              <div className="row between"><span className="muted">Project</span><b className="mono">{status.projectId ?? '—'}</b></div>
              <div className="row between"><span className="muted">User</span><b>{user ? (user.isAnonymous ? 'anonymous' : user.email ?? user.displayName ?? user.uid.slice(0, 8)) : '—'}</b></div>
              {status.reason && <div className="tiny muted" style={{ marginTop: 6 }}>{status.reason}</div>}
            </div>
            <p className="tiny muted" style={{ marginTop: 8 }}>Set VITE_FIREBASE_* in .env.local to enable Auth + Firestore saves. Public web config only — never put Admin keys in the frontend.</p>
          </Card>
        </div>
      </div>

      {/* ---------- New game modal ---------- */}
      {showNew && (
        <Modal wide title={<span className="row">{MODE_ICONS[mode]} <span>New {mode === 'career' ? 'Career' : mode === 'club' ? 'Club' : 'Career Club'} game</span></span>} onClose={() => setShowNew(false)}>
          <p className="small muted" style={{ marginBottom: 12 }}>{modeDescription(mode)}</p>
          <div className="grid g2" style={{ gap: 18 }}>
            {/* left column: profile */}
            {mode !== 'club' ? (
              <div className="col">
                <div className="card-title">Player profile</div>
                <div className="grid g2">
                  <div className="field"><label className="label">Name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={28} /></div>
                  <div className="field"><label className="label">Nationality</label>
                    <select className="select" value={nationality} onChange={(e) => setNationality(e.target.value)}>{NATIONALITIES.map((n) => <option key={n} value={n}>{n}</option>)}</select>
                  </div>
                  <div className="field"><label className="label">Age {age <= 17 && <span className="tiny muted">· youth academy start</span>}</label><input className="input" type="number" min={16} max={22} value={age} onChange={(e) => setAge(Math.max(16, Math.min(22, +e.target.value || 16)))} /></div>
                  <div className="field"><label className="label">Preferred foot</label>
                    <select className="select" value={foot} onChange={(e) => setFoot(e.target.value as any)}><option>Right</option><option>Left</option><option>Both</option></select>
                  </div>
                  <div className="field"><label className="label">Height (cm)</label><input className="input" type="number" min={150} max={210} value={heightCm} onChange={(e) => setHeightCm(+e.target.value || 180)} /></div>
                  <div className="field"><label className="label">Weight (kg)</label><input className="input" type="number" min={55} max={110} value={weightKg} onChange={(e) => setWeightKg(+e.target.value || 74)} /></div>
                  <div className="field"><label className="label">Jersey #</label><input className="input" type="number" min={1} max={99} value={jersey} onChange={(e) => setJersey(Math.max(1, Math.min(99, +e.target.value || 9)))} /></div>
                  <div className="field"><label className="label">Position</label>
                    <select className="select" value={position} onChange={(e) => pickPosition(e.target.value as Position)}>
                      {POSITION_GROUPS.map((g) => <optgroup key={g.id} label={g.label}>{g.positions.map((p) => <option key={p} value={p}>{p}</option>)}</optgroup>)}
                    </select>
                  </div>
                </div>
                <div className="row between" style={{ marginTop: 6 }}>
                  <div><div className="label">Projected overall</div><div className="row"><Ovr rating={previewRating ?? 60} seed={seed} /><span className="small muted">from your 80 free points</span></div></div>
                  <div className="right"><div className="label">Free points left</div><div className="alloc-budget" style={{ color: remaining === 0 ? 'var(--accent)' : 'var(--amber)' }}>{remaining}</div></div>
                </div>
                <div className="row between" style={{ marginTop: 4 }}>
                  <div className="label" style={{ marginBottom: 0 }}>Free Point allocation (80)</div>
                  <button className="btn sm ghost" onClick={resetAlloc}>Reset to recommended</button>
                </div>
                <div className="scroll-y" style={{ maxHeight: 260, paddingRight: 4 }}>
                  {ALL_ABILITIES.map((k) => (
                    <div key={k} className="alloc-row">
                      <span className="small" style={{ fontWeight: 600 }}>{abilityLabel(k, language, seed.burmeseLabels)}</span>
                      <div className="bar" style={{ height: 8, borderRadius: 999, background: 'var(--surface-3)', overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${Math.min(100, (alloc[k] ?? 0) * 2.5)}%`, background: 'linear-gradient(90deg,#22c55e,#86efac)' }} /></div>
                      <span className="val small">{alloc[k] ?? 0}</span>
                      <span className="row" style={{ gap: 4 }}>
                        <button className="btn sm" onClick={() => changeAlloc(k, -1)} disabled={(alloc[k] ?? 0) <= 0}>−</button>
                        <button className="btn sm" onClick={() => changeAlloc(k, 1)} disabled={remaining <= 0 || (alloc[k] ?? 0) >= 40}>+</button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="col">
                <div className="card-title">Manager profile</div>
                <p className="small muted">In Club mode you take charge of the dugout: lineups, tactics, transfers, contracts, youth academy and the full club economy (GBP). Every match day you can pick the XI and watch the simulation unfold.</p>
                <div className="grid g2" style={{ marginTop: 6 }}>
                  <div className="stat-tile"><span className="l">Formations</span><span className="n">{FORMATIONS_LIST.length}</span><span className="t">{FORMATIONS_LIST.join(' · ')}</span></div>
                  <div className="stat-tile"><span className="l">Squad size</span><span className="n">18+</span><span className="t">generated fillers with ≥2 GKs per club</span></div>
                  <div className="stat-tile"><span className="l">Currency</span><span className="n">£ GBP</span><span className="t">TV money, tickets, wages, prize money</span></div>
                  <div className="stat-tile"><span className="l">TS tokens</span><span className="n">12</span><span className="t">starter tokens for instant skill upgrades</span></div>
                </div>
              </div>
            )}

            {/* right column: club */}
            <div className="col">
              <div className="card-title">{mode === 'career' ? 'Starting club' : 'Club to manage'}</div>
              <div className="row" style={{ gap: 8 }}>
                <select className="select" value={leagueId} onChange={(e) => { setLeagueId(e.target.value); const first = seed.clubs.find((c) => c.leagueId === e.target.value); if (first) setClubId(first.id); }}>
                  <optgroup label="Tier 1">{seed.leagues.filter((l) => (l.tier ?? 1) === 1).map((l) => <option key={l.id} value={l.id}>{l.name} ({l.country})</option>)}</optgroup>
                  <optgroup label="Tier 2">{seed.leagues.filter((l) => (l.tier ?? 1) === 2).map((l) => <option key={l.id} value={l.id}>{l.name} ({l.country})</option>)}</optgroup>
                </select>
                <Badge tone="blue">{clubs.length} clubs</Badge>
              </div>
              {mode === 'career_club' && (
                <div className="field" style={{ marginTop: 8 }}>
                  <label className="label">Custom club name (replaces the weakest club in the league)</label>
                  <input className="input" value={customName} onChange={(e) => setCustomName(e.target.value)} maxLength={26} placeholder="e.g. FC Phoenix" />
                </div>
              )}
              <div className="club-grid" style={{ marginTop: 8 }}>
                {clubs.map((c) => (
                  <button key={c.id} className={cls('club-pick', clubId === c.id && 'active')} onClick={() => setClubId(c.id)}>
                    <Crest club={c} size={28} />
                    <span className="grow"><span className="cname ellipsis" style={{ display: 'block' }}>{c.name}</span><span className="cmeta">OVR {c.strength} · £{c.budgetM}m</span></span>
                  </button>
                ))}
              </div>
              <div className="small muted" style={{ marginTop: 6 }}>
                {mode === 'career' && 'Start at 16 in the club’s U19 youth academy league. Impress the coaches and the first team calls you up at 17 — then your agent brings offers from Europe’s elite.'}
                {mode === 'club' && 'Full control of the club: lineup, tactics, transfers, contracts and finances.'}
                {mode === 'career_club' && 'A brand-new club and your own player — build both into legends.'}
              </div>
            </div>
          </div>
          <div className="row between" style={{ marginTop: 16 }}>
            <button className="btn ghost" onClick={() => setShowNew(false)}>Cancel</button>
            <button className="btn primary lg" onClick={start} disabled={busy || (mode !== 'club' && remaining !== 0)}>{busy ? 'Starting…' : 'Kick off 2002-03 →'}</button>
          </div>
        </Modal>
      )}

      {/* ---------- Load modal ---------- */}
      {showLoad && (
        <Modal title="Save slots" onClose={() => setShowLoad(false)}>
          {slots.length === 0 && <div className="empty">No saves yet.</div>}
          {slots.map((s) => (
            <div key={s.id} className="row between" style={{ padding: '8px 0', borderBottom: '1px dashed var(--border)' }}>
              <div>
                <div style={{ fontWeight: 700 }}>{s.playerName} · {s.clubName}</div>
                <div className="tiny muted">{s.mode.replace('_', ' + ')} · season {s.season}-{String((s.season + 1) % 100).padStart(2, '0')} · day {s.day} · updated {new Date(s.updatedAt).toLocaleString()}</div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sm primary" onClick={async () => { if (await loadSave(s.id)) { setShowLoad(false); nav('/game'); } }}>Load</button>
                <button className="btn sm danger" onClick={() => { if (confirm('Delete this save?')) void deleteSave(s.id); }}>Delete</button>
              </div>
            </div>
          ))}
        </Modal>
      )}
    </div>
  );
}

export type { SeedData };
