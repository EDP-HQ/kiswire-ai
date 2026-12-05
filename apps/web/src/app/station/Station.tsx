'use client';

import { useCallback, useState } from 'react';
import { QuickAuthModal, type StationIdentity } from '../../components/station/QuickAuthModal';
import { InactivityWarningModal } from '../../components/station/InactivityWarningModal';
import { useAutoLock } from '../../hooks/useAutoLock';

function ActiveSession({ user, onLock, onOverride, overrideOpen }: {
  user: StationIdentity; onLock: () => void; onOverride: () => void; overrideOpen: boolean;
}) {
  const { showWarning, secondsRemaining, resetTimer } = useAutoLock({ onLock, isSupervisorSession: user.role === 'SUPERVISOR' });
  return <>
    <section className="card"><h2>Sesi aktif</h2><p>{user.name} · {user.workerId}</p><p>Peranan: {user.role}</p>
      <div className="actions">
        {user.role === 'OPERATOR' && <button type="button" onClick={onOverride}>Pengesahan penyelia</button>}
        <button type="button" onClick={onLock}>Kunci stesen</button>
      </div>
    </section>
    <InactivityWarningModal isOpen={showWarning && !overrideOpen} secondsRemaining={secondsRemaining} onStayLoggedIn={resetTimer} />
  </>;
}

export function Station({ port }: { port: number }) {
  const [user, setUser] = useState<StationIdentity>();
  const [mode, setMode] = useState<'LOGIN' | 'SUPERVISOR_OVERRIDE'>();
  const lock = useCallback(() => {
    setUser(undefined);
    setMode(undefined);
    void fetch('/api/v1/auth/station-logout', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stesenPort: port, reason: 'STATION_LOCKED' }) }).catch(() => undefined);
  }, [port]);
  const signIn = useCallback((identity: StationIdentity) => { setUser(identity); setMode(undefined); }, []);

  return <>
    <h1>Kiosk Operator</h1><p className="intro">Stesen {port} · Mod demo</p>
    {user ? <ActiveSession user={user} onLock={lock} onOverride={() => setMode('SUPERVISOR_OVERRIDE')} overrideOpen={!!mode} />
      : <section className="card"><h2>Stesen dikunci</h2><button type="button" onClick={() => setMode('LOGIN')}>Log masuk operator</button></section>}
    {mode && <QuickAuthModal key={mode} isOpen stationPort={port} purpose={mode} onSuccess={signIn} onCancel={() => setMode(undefined)} />}
  </>;
}
