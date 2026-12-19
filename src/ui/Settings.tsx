/* ============================================================================
 * Settings: language (EN / Myanmar), auto-stop, account & sync status,
 * save management, danger zone.
 * ========================================================================== */
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { seedForSave } from '../core/seed';
import { useGameStore, clubNameOf } from '../state/store';
import { Badge, Card } from './common';
import { InstallButton } from './InstallGuide';
import { t } from '../i18n';

export default function Settings() {
  const nav = useNavigate();
  const save = useGameStore((s) => s.save)!;
  const seed = seedForSave(useGameStore((s) => s.save));
  const status = useGameStore((s) => s.status);
  const user = useGameStore((s) => s.user);
  const language = useGameStore((s) => s.language);
  const saving = useGameStore((s) => s.saving);
  const lastSavedAt = useGameStore((s) => s.lastSavedAt);
  const setLanguage = useGameStore((s) => s.setLanguage);
  const setAutoStop = useGameStore((s) => s.setAutoStop);
  const toast = useGameStore((s) => s.toast);
  const deleteSave = useGameStore((s) => s.deleteSave);
  const exitToMenu = useGameStore((s) => s.exitToMenu);
  const signInGoogle = useGameStore((s) => s.signInGoogle);
  const signInEmail = useGameStore((s) => s.signInEmail);
  const signUpEmail = useGameStore((s) => s.signUpEmail);
  const signOut = useGameStore((s) => s.signOut);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');

  return (
    <div className="col" style={{ gap: 14 }}>
      <h2 style={{ fontSize: 22 }}>Settings</h2>
      <div className="grid g2">
        <Card title="Preferences">
          <div className="row between" style={{ padding: '8px 0', borderBottom: '1px dashed var(--border)' }}>
            <div><b>Language</b><div className="small muted">UI labels + ability names (Myanmar uses seed.burmeseLabels)</div></div>
            <div className="row" style={{ gap: 6 }}>
              <button className={`btn sm ${language === 'en' ? 'primary' : ''}`} onClick={() => setLanguage('en')}>English</button>
              <button className={`btn sm ${language === 'my' ? 'primary' : ''}`} onClick={() => setLanguage('my')}>မြန်မာ</button>
            </div>
          </div>
          <div className="row between" style={{ padding: '8px 0', borderBottom: '1px dashed var(--border)' }}>
            <div><b>Auto-stop on events</b><div className="small muted">Pause day-skip on matches, transfer bids, interviews, injuries, window deadlines</div></div>
            <button className={`btn sm ${save.settings.autoStop ? 'primary' : ''}`} onClick={() => setAutoStop(!save.settings.autoStop)}>{save.settings.autoStop ? 'On' : 'Off'}</button>
          </div>
          <div className="row between" style={{ padding: '8px 0' }}>
            <div><b>Currency</b><div className="small muted">All club finances and values are in GBP (£) per spec. TS token shop is priced in MMK / USD.</div></div>
            <Badge tone="green">£ GBP</Badge>
          </div>
          <div className="row between" style={{ padding: '8px 0', borderTop: '1px dashed var(--border)' }}>
            <div><b>Add to Home Screen</b><div className="small muted">Install Footy Master as a standalone app — full screen, one tap away.</div></div>
            <InstallButton />
          </div>
        </Card>

        <Card title="Account & cloud sync">
          <div className="row between" style={{ padding: '6px 0' }}><span className="muted">Mode</span><Badge tone={status.configured ? 'green' : 'amber'} dot>{status.configured ? 'Firebase (Auth + Firestore)' : 'Local (localStorage)'}</Badge></div>
          <div className="row between" style={{ padding: '6px 0' }}><span className="muted">Project</span><b className="mono small">{status.projectId ?? '—'}</b></div>
          <div className="row between" style={{ padding: '6px 0' }}><span className="muted">Signed in as</span><b className="small">{user ? (user.isAnonymous ? `Guest (${user.uid.slice(0, 8)}…)` : user.email ?? user.displayName ?? user.uid.slice(0, 8)) : '—'}</b></div>
          <div className="row between" style={{ padding: '6px 0' }}><span className="muted">Save status</span><span className="small">{saving ? 'Saving…' : `Saved${lastSavedAt ? ` ${new Date(lastSavedAt).toLocaleTimeString()}` : ''}`}</span></div>
          {status.reason && <div className="tiny muted">{status.reason}</div>}
          {status.configured ? (
            <div className="col" style={{ gap: 8, marginTop: 10 }}>
              {user && <button className="btn sm" onClick={async () => { await signOut(); toast('Signed out', 'info'); }}>Sign out</button>}
              {user?.isAnonymous && <div className="small muted">You are on a guest (anonymous) account — saves sync to this device only. Sign in to sync across devices.</div>}
              {!user && <div className="small muted">Not signed in — saves stay on this device until you sign in with Google or email.</div>}
              <button className="btn sm" onClick={async () => toast(await signInGoogle(), 'info')}>Continue with Google</button>
              <div className="row" style={{ gap: 6 }}>
                <input className="input" placeholder="email@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                <input className="input" placeholder="password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sm" onClick={async () => toast(await signInEmail(email, pw), 'info')}>Sign in</button>
                <button className="btn sm" onClick={async () => toast(await signUpEmail(email, pw), 'info')}>Create account</button>
              </div>
              <p className="tiny muted">Cloud sync uses the account you sign in with; the project must have the matching provider enabled in Firebase Console → Authentication → Sign-in method. Anonymous guest sign-in is used when the project allows it.</p>
            </div>
          ) : (
            <p className="tiny muted" style={{ marginTop: 8 }}>{status.reason && status.reason !== 'not initialised' ? `${status.reason} ` : ''}Cloud saves persist to Firestore once Authentication is enabled for the project (Anonymous + Email/Password + Google providers). Without it, saves persist in this browser only.</p>
          )}
        </Card>
      </div>

      <Card title="Current save">
        <div className="row between wrap" style={{ gap: 10 }}>
          <div className="small">
            <div><b>{save.player?.profile.name ?? 'Manager'}</b> — {clubNameOf(seed, save)} · {save.mode.replace('_', ' + ')}</div>
            <div className="muted">Season {save.season}-{String((save.season + 1) % 100).padStart(2, '0')} · day {save.dayIndex} · created {save.createdAt.slice(0, 10)} · seed {save.seededFrom}</div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm" onClick={() => { exitToMenu(); nav('/'); }}>Main menu</button>
            <button className="btn sm danger" onClick={async () => { if (confirm('Delete this save permanently?')) { await deleteSave(save.id); nav('/'); } }}>Delete save</button>
          </div>
        </div>
      </Card>
    </div>
  );
}
