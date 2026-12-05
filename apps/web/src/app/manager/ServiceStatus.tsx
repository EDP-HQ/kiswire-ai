'use client';

import { useEffect, useState } from 'react';
import { copy, type Language } from '../language';
import { agents } from '../agent-ports';

type Snapshot = {
  ollama: { online: boolean; model: string; available: boolean };
  agents: { port: number; online: boolean }[];
  databases: { jarvis: boolean | null; postgres: boolean | null; db1: boolean | null };
  db1Analysis?: { recordedAt: string; model: string; summary: string } | null;
};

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
        {([['jarvis', 'JARVIS_DB (SQL Server)'], ['db1', 'D1_DB (Main DB1 Server)'], ['postgres', 'PostgreSQL']] as const).map(([key, label]) => {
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
      <h2>{text.agents}</h2>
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
  </>;
}
