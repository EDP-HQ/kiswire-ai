'use client';

import { useEffect, useState } from 'react';
import { copy, type Language } from '../language';
import { agents } from '../agent-ports';
import { adminCopy } from './ai-admin/admin-copy';

type Snapshot = {
  ollama: { online: boolean; model: string; available: boolean };
  agents: { port: number; online: boolean }[];
  databases: { jarvis: boolean | null; postgres: boolean | null; db1: boolean | null; db2: boolean | null };
  db1Analysis?: { recordedAt: string; model: string; summary: string } | null;
  activeAgents?: { code: string; name: string; type: 'orchestrator' | 'department' | 'specialist' }[] | null;
};

function agentTitle(code: string) {
  return code.split('_').filter(Boolean).map(word =>
    /^(AI|API|DB1|EDP|HR|IT|SQL)$/.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
  ).join(' ');
}

export function ServiceStatus({ language, statusToken }: { language: Language; statusToken?: string }) {
  const text = copy[language];
  const [snapshot, setSnapshot] = useState<Snapshot | 'unavailable'>();

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const response = await fetch('/api/manager/status', {
          cache: 'no-store',
          headers: statusToken ? { 'X-Kiswire-Manager-Status': statusToken } : undefined,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
        });
        const next = response.ok ? await response.json() as Snapshot : 'unavailable';
        if (!controller.signal.aborted) setSnapshot(next);
      } catch {
        if (!controller.signal.aborted) setSnapshot('unavailable');
      }
      if (!controller.signal.aborted) timer = setTimeout(update, 15000);
    }
    void update();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [statusToken]);

  const status = snapshot === 'unavailable' ? undefined : snapshot;
  const pending = snapshot === undefined;
  return <>
    <section className="card">
      <h2>{text.databases}</h2>
      <ul className="service-status-list" aria-live="polite">
        {([['jarvis', 'JARVIS_DB (SQL Server)'], ['db1', 'DB1 (SQL Server)'], ['db2', 'DB2 (SQL Server)'], ['postgres', 'PostgreSQL']] as const).map(([key, label]) => {
          const online = status?.databases?.[key];
          return <li key={key}>
            <span>{label}</span>
            <span className={online === true ? 'status' : online === false ? 'status-offline' : undefined}>
              {pending ? text.checking : online === true ? text.connected : online === false ? text.offline : text.unavailable}
            </span>
          </li>;
        })}
      </ul>
      {status?.db1Analysis && <div className="db1-analysis">
        <h3>{text.db1Analysis}</h3>
        <p>{status.db1Analysis.summary}</p>
        <p className="analysis-meta">{status.db1Analysis.model} · {new Date(status.db1Analysis.recordedAt).toLocaleString(language)}</p>
      </div>}
    </section>
    <section className="card">
      <h2>Ollama</h2>
      <p role="status" className={status?.ollama.online ? 'status' : undefined}>
        {pending ? text.checking : status?.ollama.online ? text.online : text.unavailable}
      </p>
      {status?.ollama.online && <p>{status.ollama.model} · {status.ollama.available ? text.modelAvailable : text.modelMissing}</p>}
    </section>
    <section className="card">
      <h2>{text.workplaces}</h2>
      <ul className="service-status-list" aria-live="polite">
        {agents.map(({ port, label }) => {
          const online = status?.agents?.find(agent => agent.port === port)?.online;
          return <li key={port}>
            <span>{text[label]} {port}</span>
            <span className={online === true ? 'status' : online === false ? 'status-offline' : undefined}>
              {pending ? text.checking : online === true ? text.online : online === false ? text.offline : text.unavailable}
            </span>
          </li>;
        })}
      </ul>
    </section>
    <section className="card">
      <h2>{text.activeAgents}</h2>
      {status?.activeAgents?.length ? <ul className="service-status-list" aria-live="polite">
        {status.activeAgents.map(agent => {
          const workplace = agents.find(entry => 'registryCode' in entry && entry.registryCode === agent.code);
          const online = status.agents.find(entry => entry.port === workplace?.port)?.online;
          return <li key={agent.code}>
            <span>{agent.name}<span className="ai-record-subtitle">{agentTitle(agent.code)} - {adminCopy[language][agent.type]}</span></span>
            <span className={online === false ? 'status-offline' : 'status'}
              title={workplace ? `${text.workplaces} · Port ${workplace.port}` : undefined}>
              {!workplace ? adminCopy[language].active : online === true ? text.online : online === false ? text.offline : text.unavailable}
            </span>
          </li>;
        })}
      </ul> : <p role="status">
        {pending ? text.checking : status?.activeAgents ? text.noActiveAgents : text.unavailable}
      </p>}
    </section>
  </>;
}
