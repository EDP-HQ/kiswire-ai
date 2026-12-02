"use client";

import { useEffect, useState } from "react";
import { Button, Panel } from "@factory_ai/ui";
import styles from "./collection.module.css";

type CollectionRun = {
  id: string;
  user: string;
  userId: number;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  status: string;
  commands: number;
  apiCalls: number;
  filesCreated: number;
  metadata: { tables: number; views: number } | null;
  summary: string | null;
  summarySource: "ollama" | "system" | null;
};

type History = { configured: boolean; runs: CollectionRun[] };

async function request<T>(method: "GET" | "POST", signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/collection-runs", {
    method, signal, headers: method === "POST" ? { "X-JARVIS-Collection": "1" } : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    if (response.status === 403 && result?.message === "Forbidden") {
      throw new Error("Global IT administrator access is required for collection runs.");
    }
    throw new Error(result?.message ?? "Collection service unavailable.");
  }
  return result;
}

export function CollectionRuns() {
  const [history, setHistory] = useState<History>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    request<History>("GET", controller.signal).then(setHistory).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, []);

  async function refresh() {
    setError("");
    try {
      setHistory(await request<History>("GET"));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not refresh collection history.");
    }
  }

  async function collect() {
    setBusy(true);
    setError("");
    try {
      const result = await request<CollectionRun>("POST");
      setHistory(previous => previous && {
        ...previous,
        runs: [result, ...previous.runs.filter(run => run.id !== result.id)].slice(0, 25),
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Collection failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <Panel className={styles.source} aria-labelledby="collection-source">
        <div>
          <h2 id="collection-source">KSB database metadata</h2>
          <p>Read-only collection of visible table and view counts.</p>
          {history && !history.configured && <p>Set up the dedicated read-only KSB login to run collection.</p>}
        </div>
        <Button type="button" onClick={collect} disabled={!history?.configured || busy}>
          {busy ? "Collecting…" : "Run collection"}
        </Button>
      </Panel>
      {busy && <p role="status">Collecting KSB metadata and preparing the summary…</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <section aria-labelledby="collection-history">
        <div className={styles.heading}>
          <h2 id="collection-history">Transaction history</h2>
          <Button type="button" variant="secondary" onClick={refresh} disabled={busy}>Refresh</Button>
        </div>
        <p className={styles.hint}>Commands count factory SQL requests. API calls count service calls for the run.</p>
        {!history && !error && <p role="status">Loading collection history…</p>}
        {history?.runs.length === 0 && <p>No collection runs recorded.</p>}
        {history?.runs.map(run => (
          <Panel key={run.id} className={styles.run}>
            <div className={styles.heading}>
              <h3><time dateTime={run.startedAt}>{new Date(run.startedAt).toLocaleString()}</time></h3>
              <strong className={styles.status} data-status={run.status}>{run.status}</strong>
            </div>
            <dl className={styles.metrics}>
              <div><dt>User</dt><dd>{run.user} (#{run.userId})</dd></div>
              <div><dt>Elapsed time</dt><dd>{run.durationMs === null
                ? (run.status === "running" ? "Pending" : "Unavailable") : `${(run.durationMs / 1000).toFixed(1)} s`}</dd></div>
              <div><dt>Commands</dt><dd>{run.commands}</dd></div>
              <div><dt>API calls</dt><dd>{run.apiCalls}</dd></div>
              <div><dt>Files created</dt><dd>{run.filesCreated}</dd></div>
            </dl>
            {run.metadata && <p>{run.metadata.tables} visible tables · {run.metadata.views} visible views</p>}
            {run.summary && <p><strong>{run.summarySource === "ollama" ? "AI summary" : "Run summary"}</strong> {run.summary}</p>}
            <small className={styles.hint}>Run {run.id}</small>
          </Panel>
        ))}
      </section>
    </div>
  );
}
