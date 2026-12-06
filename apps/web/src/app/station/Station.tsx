'use client';

import { useCallback, useState } from 'react';
import { QuickAuthModal, type StationIdentity } from '../../components/station/QuickAuthModal';
import { InactivityWarningModal } from '../../components/station/InactivityWarningModal';
import { useAutoLock } from '../../hooks/useAutoLock';
import { copy, type Language } from '../language';
import { agents } from '../agent-ports';
import { DepartmentWorkspace } from './DepartmentWorkspace';
import { workplaceCopy } from './workplace-copy';

function ActiveSession({ user, onLock, onOverride, overrideOpen, language }: {
  user: StationIdentity; onLock: () => void; onOverride: () => void; overrideOpen: boolean; language: Language;
}) {
  const { showWarning, secondsRemaining, resetTimer } = useAutoLock({ onLock, isSupervisorSession: user.role === 'SUPERVISOR' });
  const text = copy[language];
  return <>
    <section className="card station-session">
      <div><strong>{user.name} · {user.workerId}</strong><span>{text[user.role]}</span></div>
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
  const department = agents.find((agent) => agent.port === port && 'registryCode' in agent);
  const departmentName = department && text[department.label];
  const [user, setUser] = useState<StationIdentity>();
  const [mode, setMode] = useState<'LOGIN' | 'SUPERVISOR_OVERRIDE'>();
  const lock = useCallback(() => {
    setUser(undefined);
    setMode(undefined);
    void fetch('/api/v1/auth/station-logout', { method: 'POST', keepalive: true, headers: {
      'Content-Type': 'application/json', Authorization: `Bearer ${user?.sessionToken ?? ''}`,
    },
      body: JSON.stringify({ stesenPort: port, reason: 'STATION_LOCKED' }) }).catch(() => undefined);
  }, [port, user?.sessionToken]);
  const signIn = useCallback((identity: StationIdentity) => { setUser(identity); setMode(undefined); }, []);

  return <>
    <h1>{departmentName ? workplaceCopy[language].title(departmentName) : text.kiosk}</h1>
    <p className="intro">{text.station} {port} · {text.demo}</p>
    {user ? <>
      <ActiveSession user={user} onLock={lock} onOverride={() => setMode('SUPERVISOR_OVERRIDE')} overrideOpen={!!mode} language={language} />
      {departmentName && <DepartmentWorkspace key={user.sessionToken} department={departmentName} language={language} token={user.sessionToken} />}
    </>
      : <section className="card"><h2>{text.locked}</h2><button type="button" onClick={() => setMode('LOGIN')}>{text.signIn}</button></section>}
    {mode && <QuickAuthModal key={mode} isOpen stationPort={port} purpose={mode} currentSessionToken={user?.sessionToken}
      onSuccess={signIn} onCancel={() => setMode(undefined)} language={language} />}
  </>;
}
