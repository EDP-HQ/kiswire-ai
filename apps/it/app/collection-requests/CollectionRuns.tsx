"use client";

import { useEffect, useState } from "react";
import { Button, Panel } from "@factory_ai/ui";
import { AccessRequestForm, AccessRequestHistory, type AccessRequest, type RequestColumn } from "./ColumnAccess";
import styles from "./collection.module.css";

type DatabaseObject = { id: number; schemaName: string; name: string; kind: "table" | "view" };
type Preview = { object: DatabaseObject; columns: string[]; rows: (string | null)[][] };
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
  objectId?: number;
  sample?: { object: DatabaseObject; rowCount: number; columns: string[] };
  summary: string | null;
  summarySource: "ollama" | "system" | null;
};

type History = { configured: boolean; runs: CollectionRun[]; accessRequests?: AccessRequest[] };

async function request<T>(options: RequestInit = {}, query = ""): Promise<T> {
  const response = await fetch("/api/collection-runs" + query, options);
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
  const [catalog, setCatalog] = useState<DatabaseObject[]>();
  const [catalogError, setCatalogError] = useState("");
  const [filter, setFilter] = useState("");
  const [selection, setSelection] = useState("");
  const [access, setAccess] = useState<{ selection: string; columnCount: number; columns?: RequestColumn[]; error?: string }>();
  const [accessRevision, setAccessRevision] = useState(0);
  const [preview, setPreview] = useState<Preview>();
  const configured = history?.configured;
  const runningRun = history?.runs.find(run => run.status === "running");
  const watchHistory = busy || !!runningRun;

  useEffect(() => {
    const controller = new AbortController();
    request<History>({ signal: controller.signal }).then(setHistory).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!watchHistory) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const latest = await request<History>({ signal: controller.signal });
        if (controller.signal.aborted) return;
        setHistory(previous => {
          const runs = new Map(previous?.runs.map(run => [run.id, run]));
          for (const run of latest.runs) {
            const stored = runs.get(run.id);
            if (run.status !== "running" || !stored || stored.status === "running") runs.set(run.id, run);
          }
          return { ...(previous ?? latest), runs: [...runs.values()]
            .sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 25) };
        });
      } catch { /* Retry polling without replacing the last successful history. */ }
      if (!controller.signal.aborted) timer = setTimeout(poll, 2_000);
    }

    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [watchHistory]);

  useEffect(() => {
    if (!configured) return;
    const controller = new AbortController();
    request<DatabaseObject[]>({ signal: controller.signal }, "?catalog=1").then(setCatalog).catch((failure: Error) => {
      if (!controller.signal.aborted) setCatalogError(failure.message);
    });
    return () => controller.abort();
  }, [configured]);

  useEffect(() => {
    if (!configured || !selection) return;
    const controller = new AbortController();
    request<{ columnCount: number; columns: RequestColumn[] }>({ signal: controller.signal }, `?objectId=${selection}`)
      .then(({ columnCount, columns }) => setAccess({ selection, columnCount, columns }))
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setAccess({ selection, columnCount: 0, error: failure.message });
      });
    return () => controller.abort();
  }, [configured, selection, accessRevision]);

  async function refresh() {
    setError("");
    try {
      setHistory(await request<History>());
      setAccess(undefined);
      setAccessRevision(revision => revision + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not refresh collection history.");
    }
  }

  async function collect(objectId?: number) {
    setBusy(true);
    setError("");
    setPreview(undefined);
    try {
      const { preview: resultPreview, ...result } = await request<CollectionRun & { preview?: Preview }>({
        method: "POST",
        headers: { "X-JARVIS-Collection": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ objectId }),
      });
      setPreview(resultPreview);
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

  async function updateColumnAccess(operation: string, body: object) {
    const result = await request<AccessRequest>({
      method: "POST",
      headers: { "X-JARVIS-Collection": "1", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, "?access=" + encodeURIComponent(operation));
    setHistory(previous => previous && {
      ...previous, accessRequests: [result, ...(previous.accessRequests ?? []).filter(item => item.id !== result.id)],
    });
    if (result.status === "verified") {
      setAccess(undefined);
      setAccessRevision(revision => revision + 1);
    }
  }

  const selectionLabel = (object: DatabaseObject) => `${object.schemaName}.${object.name} (${object.kind})`;
  const matchingObjects = catalog?.filter(object =>
    String(object.id) === selection || selectionLabel(object).toLowerCase().includes(filter.trim().toLowerCase()));
  const selectedAccess = access?.selection === selection ? access : undefined;

  return (
    <div className={styles.page}>
      <Panel className={styles.source} aria-labelledby="collection-source">
        <div>
          <h2 id="collection-source">KSB database metadata</h2>
          <p>Read-only counts of visible tables and views in the configured DB1 collection database.</p>
          {history && !history.configured && <p>Set up the dedicated read-only KSB login to run collection.</p>}
        </div>
        <Button type="button" onClick={() => collect()} disabled={!configured || busy}>
          {busy ? "Collecting…" : "Run collection"}
        </Button>
      </Panel>
      {configured && (
        <Panel className={styles.picker} aria-labelledby="sample-heading">
          <h2 id="sample-heading">DB1 table and view preview</h2>
          <p>Preview up to five rows from columns the DB1 login can read. The AI receives a profile of the sample.</p>
          <div className={styles.pickerFields}>
            <label>
              Filter tables and views
              <input type="search" value={filter} onChange={event => setFilter(event.target.value)} disabled={busy} />
            </label>
            <label>
              Table or view
              <select value={selection} onChange={event => {
                setAccess(undefined);
                setSelection(event.target.value);
                setPreview(undefined);
              }}
                disabled={busy || !catalog?.length}>
                <option value="">{catalog ? "Select a table or view" : "Loading objects…"}</option>
                {matchingObjects?.map(object => (
                  <option key={object.id} value={object.id}>{selectionLabel(object)}</option>
                ))}
              </select>
            </label>
            <Button type="button" onClick={() => collect(Number(selection))} disabled={!selectedAccess?.columnCount || busy}>
              Preview and summarize
            </Button>
          </div>
          {catalogError && <p role="alert" className={styles.error}>{catalogError}</p>}
          {selection && !selectedAccess && <p role="status">Checking read access…</p>}
          {selectedAccess?.error && <p role="alert" className={styles.error}>{selectedAccess.error}</p>}
          {selectedAccess && !selectedAccess.error && selectedAccess.columnCount === 0 &&
            <p role="status">The DB1 reader needs SELECT on approved columns for this object.</p>}
          {matchingObjects?.length === 0 && <p>No matching tables or views.</p>}
          {selectedAccess?.columns?.some(column => !column.readable) && (
            <AccessRequestForm key={selection} columns={selectedAccess.columns}
              submit={(columnIds, reason) => updateColumnAccess("request", {
                objectId: Number(selection), columnIds, reason,
              })} />
          )}
        </Panel>
      )}
      {watchHistory && <p role="status">{runningRun?.metadata || runningRun?.sample
        ? "DB1 results saved. Preparing the AI summary…" : "Reading DB1…"}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {preview && (
        <Panel aria-labelledby="sample-preview">
          <h2 id="sample-preview">Sample from {preview.object.schemaName}.{preview.object.name}</h2>
          {preview.rows.length ? (
            <div className={styles.tableScroll} tabIndex={0} aria-label="Preview rows">
              <table className={styles.sampleTable}>
                <thead><tr>{preview.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
                <tbody>{preview.rows.map((row, index) => (
                  <tr key={index}>{row.map((value, column) => <td key={column}>{value ?? "NULL"}</td>)}</tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p>This table or view returned no rows.</p>}
        </Panel>
      )}
      <section aria-labelledby="collection-history">
        <div className={styles.heading}>
          <h2 id="collection-history">Transaction history</h2>
          <Button type="button" variant="secondary" onClick={refresh} disabled={busy}>Refresh</Button>
        </div>
        <p className={styles.hint}>Commands count factory SQL requests. API calls count service calls for the run.</p>
        {!history && !error && <p role="status">Loading collection history…</p>}
        {history?.runs.length === 0 && !watchHistory && <p>No collection runs recorded.</p>}
        <AccessRequestHistory requests={history?.accessRequests ?? []}
          review={(id, decision) => updateColumnAccess(id, { decision })} />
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
            {run.sample
              ? <p>{selectionLabel(run.sample.object)} · {run.sample.rowCount} sample rows · {run.sample.columns.length} columns</p>
              : run.objectId !== undefined && <p>DB1 object ID {run.objectId}</p>}
            {run.summary && <p><strong>{run.summarySource === "ollama" ? "AI summary" : "Run summary"}</strong> {run.summary}</p>}
            <small className={styles.hint}>Run {run.id}</small>
          </Panel>
        ))}
      </section>
    </div>
  );
}
