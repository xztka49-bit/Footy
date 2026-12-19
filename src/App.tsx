import React, { useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useGameStore } from './state/store';
import Landing from './ui/Landing';
import GameShell from './ui/GameShell';

export default function App() {
  const ready = useGameStore((s) => s.ready);
  const init = useGameStore((s) => s.init);
  useEffect(() => { void init(); }, [init]);

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div className="col center" style={{ gap: 10 }}>
          <span className="brand-logo" style={{ margin: '0 auto', width: 48, height: 48, fontSize: 24 }}>⚽</span>
          <div style={{ fontWeight: 800, fontSize: 18 }}>Loading European Football Simulator…</div>
          <div className="small muted">Building the 2002–2026 seed, connecting to Firebase…</div>
        </div>
      </div>
    );
  }

  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/game" element={<GameShell />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
