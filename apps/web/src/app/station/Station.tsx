'use client';

import { useCallback, useState } from 'react';
import { QuickAuthModal, type StationIdentity } from '../../components/station/QuickAuthModal';
import { InactivityWarningModal } from '../../components/station/InactivityWarningModal';
import { useAutoLock } from '../../hooks/useAutoLock';
import { copy, type Language } from '../language';

function ActiveSession({ user, onLock, onOverride, overrideOpen, language }: {
  user: StationIdentity; onLock: () => void; onOverride: () => void; overrideOpen: boolean; language: Language;
}) {
  const { showWarning, secondsRemaining, resetTimer } = useAutoLock({ onLock, isSupervisorSession: user.role === 'SUPERVISOR' });
  const text = copy[language];
  return <>
    <section className="card"><h2>{text.activeSession}</h2><p>{user.name} · {user.workerId}</p><p>{text.role} · {text[user.role]}</p>
      <div className="actions">
        {user.role === 'OPERATOR' && <button type="button" onClick={onOverride}>{text.override}</button>}
        <button type="button" onClick={onLock}>{text.lock}</button>
      </div>
    </section>
    <InactivityWarningModal isOpen={showWarning && !overrideOpen} secondsRemaining={secondsRemaining} onStayLoggedIn={resetTimer} language={language} />
  </>;
}

export function Station({ port, language }: { port: number; language: Language }) {
  const text = copy[language];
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
    <h1>{text.kiosk}</h1><p className="intro">{text.station} {port} · {text.demo}</p>
    {user ? <ActiveSession user={user} onLock={lock} onOverride={() => setMode('SUPERVISOR_OVERRIDE')} overrideOpen={!!mode} language={language} />
      : <section className="card"><h2>{text.locked}</h2><button type="button" onClick={() => setMode('LOGIN')}>{text.signIn}</button></section>}
    {mode && <QuickAuthModal key={mode} isOpen stationPort={port} purpose={mode} onSuccess={signIn} onCancel={() => setMode(undefined)} language={language} />}
  </>;
}
