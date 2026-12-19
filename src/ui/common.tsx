/* ============================================================================
 * Shared UI primitives (small, dependency-free).
 * ========================================================================== */
import React from 'react';
import type { ClubDef, SeedData } from '../core/types';

export function cls(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function Card({ title, right, children, className, tight }: { title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string; tight?: boolean }) {
  return (
    <div className={cls('card', tight && 'tight', className)}>
      {title && <div className="card-title">{title}<span className="right">{right}</span></div>}
      {children}
    </div>
  );
}

/** Club crest: coloured square with initials. */
export function Crest({ club, size = 34 }: { club?: Pick<ClubDef, 'name' | 'colors'> | null; size?: number }) {
  const name = club?.name ?? '?';
  const initials = name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const [c1, c2] = club?.colors ?? ['#334155', '#94a3b8'];
  return (
    <span className="club-crest" style={{ width: size, height: size, fontSize: Math.max(9, size * 0.36), background: `linear-gradient(135deg, ${c1} 0 55%, ${c2} 55% 100%)`, color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,.65)' }}>
      {initials}
    </span>
  );
}

/** Overall rating chip coloured by class tier. */
export function Ovr({ rating, seed }: { rating: number; seed: SeedData }) {
  const tier = seed.classTiers.find((t) => rating >= t.minRating && rating <= t.maxRating);
  const name = (tier?.name ?? '').toLowerCase();
  const k = name.includes('legend') ? 'legendary' : name.includes('world') ? 'world' : name.includes('special') ? 'special' : name.includes('rising') ? 'rising' : 'rare';
  return <span className={cls('ovr', k)} title={tier?.name}>{Math.round(rating)}</span>;
}

export function Bar({ value, max = 100, tone, color }: { value: number; max?: number; tone?: 'blue' | 'amber' | 'red'; color?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className={cls('progress', tone)}>
      <i style={{ width: `${pct}%`, ...(color ? { background: color } : {}) }} />
    </div>
  );
}

export function Badge({ tone, children, dot }: { tone?: 'green' | 'amber' | 'red' | 'blue' | 'purple'; children: React.ReactNode; dot?: boolean }) {
  return <span className={cls('badge', tone, dot && 'dot')}>{children}</span>;
}

export function Modal({ title, onClose, children, wide }: { title: React.ReactNode; onClose?: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="modal-back" onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={cls('modal', wide && 'wide')}>
        <div className="row between" style={{ marginBottom: 10 }}>
          <h3>{title}</h3>
          {onClose && <button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

/** Form pills: W/D/L row. */
export function FormRow({ form }: { form: ('W' | 'D' | 'L')[] }) {
  if (!form?.length) return <span className="muted tiny">—</span>;
  return (
    <span className="row" style={{ gap: 3 }}>
      {form.slice(-5).map((f, i) => (
        <span key={i} className={cls('badge', f === 'W' ? 'green' : f === 'D' ? 'amber' : 'red')} style={{ padding: '1px 5px', minWidth: 18, justifyContent: 'center' }}>{f}</span>
      ))}
    </span>
  );
}
