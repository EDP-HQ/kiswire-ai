"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./catalog.module.css";

type Choice = { id: number; code: string; name: string };
type Tag = { factories: number[]; divisions: number[]; roles: number[]; reason: string };
const kindLabels = { table: "Table", view: "View", function: "Function", "stored procedure": "Stored procedure" } as const;
type ObjectKind = keyof typeof kindLabels;
type Item = { key: string; name: string; schemaName: string; databaseName: string;
  kind: ObjectKind; runId: string | null; draft: Tag | null; reviewed: Tag | null; version: number };
type SourceDatabase = { name: string; state: string; status: "available" | "unavailable" | "query failed"; count: number; classified: number };
type CatalogJob = { id: string; state: "running" | "completed" | "incomplete" | "stopped"; failed: number; stopRequested: boolean;
  databases: { name: string; total: number; classified: number }[] };
type Data = { items: Item[]; databases: SourceDatabase[]; factories: Choice[]; divisions: Choice[]; roles: Choice[];
  job: CatalogJob | null; history: { id: number; action: string; entity_id: string; created_at: string }[] };

const pageSize = 25;
const initialBatchSize = 2;
const api = "/api/table-catalog";
const tagFields = { factories: "Factories", divisions: "Divisions", roles: "Roles" } as const;

class CatalogRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(action?: string, input?: unknown): Promise<T> {
  const write = action && action !== "progress";
  const result = await fetch(action ? api + "?action=" + action : api, {
    cache: "no-store", ...(write && { method: "POST", body: JSON.stringify(input),
      headers: { "Content-Type": "application/json", "X-JARVIS-Collection": "1" } }),
  });
  const data = await result.json();
  if (!result.ok) throw new CatalogRequestError(result.status === 403 ? "Global IT admin access is required." :
    typeof data.message === "string" ? data.message : "Table Catalog request failed.", result.status);
  return data;
}
const status = (item: Item) => item.reviewed ? "Reviewed" : item.draft ? "AI draft" : "Not classified";
const qualified = (item: Item) => [item.databaseName, item.schemaName, item.name].join(".");
const labels = (ids: number[] | undefined, choices: Choice[]) =>
  ids?.length ? ids.map(id => choices.find(c => c.id === id)?.name ?? "Inactive tag #" + id).join(", ") : "Unknown";

export function Catalog() {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [database, setDatabase] = useState("");
  const [kind, setKind] = useState("");
  const [factory, setFactory] = useState("");
  const [division, setDivision] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<CatalogJob | null>(null);
  const stop = useRef(false);
  const [edit, setEdit] = useState<{ item: Item; tags: Tag }>();
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const editingKey = edit?.item.key;
  const load = async () => {
    const catalog = await request<Data>();
    setData(catalog);
    setJob(catalog.job);
  };
  const fail = (reason: unknown) => setError(reason instanceof Error ? reason.message : "Request failed.");
  useEffect(() => { void load().catch(fail); return () => { stop.current = true; }; }, []);
  const jobRunning = job?.state === "running";
  useEffect(() => {
    if (!jobRunning) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const { job: update } = await request<{ job: CatalogJob | null }>("progress");
        if (!active) return;
        if (update?.state === "running") setJob(update);
        else { await load(); return; }
      } catch { /* Keep the last progress snapshot until the API responds. */ }
      if (active) timer = setTimeout(poll, 12_000);
    };
    timer = setTimeout(poll, 12_000);
    return () => { active = false; clearTimeout(timer); };
  }, [jobRunning]);
  useEffect(() => { if (editingKey) reviewHeading.current?.focus(); }, [editingKey]);
  const filtered = (data?.items ?? []).filter(item => {
    const tags = item.reviewed ?? item.draft;
    return (!query.trim() || qualified(item).toLowerCase().includes(query.trim().toLowerCase())) &&
      (!filter || status(item) === filter) && (!database || item.databaseName === database) && (!kind || item.kind === kind) &&
      (!factory || tags?.factories.includes(+factory)) && (!division || tags?.divisions.includes(+division)) &&
      (!role || tags?.roles.includes(+role));
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const activePage = Math.min(page, pageCount - 1);
  const pending = filtered.filter(i => !i.draft && !i.reviewed);
  const selectedPending = pending.filter(i => selected.includes(i.key));
  const visible = filtered.slice(activePage * pageSize, (activePage + 1) * pageSize);
  const runProgress = new Map(jobRunning ? job.databases.map(source => [source.name, source]) : []);
  const databaseRows = data?.databases.filter(source => source.status === "available").map(source => {
    const running = runProgress.get(source.name);
    return { name: source.name, total: running?.total ?? source.count, classified: Math.max(running?.classified ?? 0, source.classified) };
  }) ?? [];

  async function changeJob(action: "classify-all" | "stop-all") {
    setBusy(true); setError(""); setNotice("");
    try { setJob((await request<{ job: CatalogJob | null }>(action, {})).job); }
    catch (reason) { fail(reason); }
    finally { setBusy(false); }
  }

  async function classify(items: Item[]) {
    if (!items.length || busy || jobRunning) return;
    setBusy(true); setError(""); stop.current = false;
    let saved = 0, lastId = "";
    let failed = false;
    let batchSize = initialBatchSize;
    try {
      for (let offset = 0; offset < items.length && !stop.current;) {
        const batch = items.slice(offset, offset + batchSize);
        setNotice("Classifying " + (offset + 1) + "–" + (offset + batch.length) + " of " + items.length + " objects…");
        try {
          const result = await request<{ saved: number; runId?: string }>("classify", { keys: batch.map(i => i.key) });
          saved += result.saved;
          lastId = result.runId ?? lastId;
          offset += batch.length;
          setSelected(old => old.filter(key => !batch.some(i => i.key === key)));
        } catch (reason) {
          if (!(reason instanceof CatalogRequestError) || reason.status !== 503 || batch.length === 1) throw reason;
          batchSize = 1;
        }
      }
    } catch (reason) { failed = true; fail(reason); }
    finally {
      setNotice((failed || stop.current ? "Stopped. " : "") + saved + " new drafts saved." +
        (lastId ? " Last run: " + lastId : ""));
      try { await load(); } catch (reason) { if (!failed) fail(reason); }
      setBusy(false);
    }
  }

  async function review(event: React.FormEvent) {
    event.preventDefault();
    if (!edit || busy) return;
    setBusy(true); setError("");
    try {
      const result = await request<{ reviewed: Tag; version: number }>("review", {
        key: edit.item.key, version: edit.item.version, tags: edit.tags,
      });
      setData(old => old && ({ ...old, items: old.items.map(i => i.key === edit.item.key ? { ...i, ...result } : i),
        databases: old.databases.map(source => edit.item.version === 0 && source.name === edit.item.databaseName
          ? { ...source, classified: source.classified + 1 } : source) }));
      setSelected(old => old.filter(key => key !== edit.item.key));
      setNotice("Classification saved for " + qualified(edit.item) + "."); setEdit(undefined);
    } catch (reason) { fail(reason); } finally { setBusy(false); }
  }

  const openReview = (item: Item) => {
    if (!data) return;
    const tags = item.reviewed ?? item.draft ?? { factories: [], divisions: [], roles: [], reason: "" };
    setEdit({ item, tags: { ...tags,
      factories: tags.factories.filter(id => data.factories.some(c => c.id === id)),
      divisions: tags.divisions.filter(id => data.divisions.some(c => c.id === id)),
      roles: tags.roles.filter(id => data.roles.some(c => c.id === id)),
    } });
  };

  return <section className={styles.catalog}>
    <p>Classify DB1 objects using metadata only. Review tags before relying on them. Tags never grant access.</p>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!data ? <button disabled={busy} onClick={() => { setError(""); void load().catch(fail); }}>Reload catalog</button> : <>
      <div className={styles.controls}>
        <label>Find object <input value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} /></label>
        <label>Status <select value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }}>
          <option value="">All statuses</option><option>Not classified</option><option>AI draft</option><option>Reviewed</option>
        </select></label>
        <label>Database <select value={database} onChange={e => { setDatabase(e.target.value); setPage(0); }}>
          <option value="">All databases</option>{data.databases.map(source => <option key={source.name} value={source.name}>
            {source.name} ({source.status === "available" ? source.count : source.status})
          </option>)}
        </select></label>
        <label>Object type <select value={kind} onChange={e => { setKind(e.target.value); setPage(0); }}>
          <option value="">All types</option>{Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Factory <select value={factory} onChange={e => { setFactory(e.target.value); setPage(0); }}>
          <option value="">All factories</option>{data.factories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        <label>Division <select value={division} onChange={e => { setDivision(e.target.value); setPage(0); }}>
          <option value="">All divisions</option>{data.divisions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        <label>Role <select value={role} onChange={e => { setRole(e.target.value); setPage(0); }}>
          <option value="">All roles</option>{data.roles.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
      </div>
      <div className={styles.controls}>
        <button disabled={busy || jobRunning || !!edit || !databaseRows.some(source => source.classified < source.total)} onClick={() => void changeJob("classify-all")}>Classify all databases</button>
        {jobRunning && <button disabled={busy || job.stopRequested} onClick={() => void changeJob("stop-all")}>Stop after this batch</button>}
        <button disabled={busy || jobRunning || !selectedPending.length || !!edit} onClick={() => void classify(selectedPending)}>AI sort selected ({selectedPending.length})</button>
        <button disabled={busy || jobRunning || !pending.length || !!edit} onClick={() => void classify(pending)}>AI sort matching unclassified ({pending.length})</button>
        {busy && !jobRunning && !edit && notice.startsWith("Classifying") && <button onClick={() => { stop.current = true; }}>Stop after this batch</button>}
        <button disabled={busy} onClick={() => { setError(""); void load().catch(fail); }}>Refresh</button>
      </div>
      {job && <p role="status">{jobRunning ? (job.stopRequested ? "Stopping after this batch…" : "Classification running on the server.") :
        job.state === "completed" ? "Classification completed." : "Classification " + job.state + "."}
        {job.failed > 0 && ` ${job.failed} objects failed. Starting again retries objects without a saved draft.`}</p>}
      {databaseRows.length > 0 && <details open><summary>Classification progress by database</summary>
        <div className={styles.scroll}><table>
          <thead><tr><th scope="col">Database</th><th scope="col">Classified</th><th scope="col">Total objects</th><th scope="col">Remaining</th></tr></thead>
          <tbody>{databaseRows.map(source => <tr key={source.name}>
            <th scope="row">{source.name}</th><td>{source.classified}</td><td>{source.total}</td><td>{source.total - source.classified}</td>
          </tr>)}</tbody>
        </table></div>
      </details>}
      <p>{filtered.length} of {data.items.length} visible objects · {data.items.filter(i => i.reviewed).length} reviewed</p>
      <details><summary>Database discovery ({data.databases.length})</summary>
        {data.databases.length ? <ul>{data.databases.map(source => <li key={source.name}>
          {source.name} · {source.state} · {source.status === "available" ? `${source.count} visible objects` : source.status}
        </li>)}</ul> : <p>No user databases are visible to the DB1 reader.</p>}
      </details>
      <div className={styles.scroll}><table>
        <thead><tr><th scope="col">Select</th><th scope="col">Database</th><th scope="col">Object</th><th scope="col">Type</th><th scope="col">Factories</th><th scope="col">Divisions</th><th scope="col">Roles</th><th scope="col">Status</th><th scope="col">Review</th></tr></thead>
        <tbody>{visible.map(item => {
          const tag = item.reviewed ?? item.draft;
          return <tr key={item.key}>
            <td><input type="checkbox" aria-label={"Select " + qualified(item)} disabled={busy || !!tag}
              checked={selected.includes(item.key)} onChange={e => {
                const checked = e.currentTarget.checked;
                setSelected(old => checked ? [...old, item.key] : old.filter(key => key !== item.key));
              }} /></td>
            <td>{item.databaseName}</td><th scope="row">{item.schemaName}.{item.name}{tag && <small>{tag.reason}</small>}</th>
            <td>{kindLabels[item.kind]}</td>
            <td>{labels(tag?.factories, data.factories)}</td><td>{labels(tag?.divisions, data.divisions)}</td>
            <td>{labels(tag?.roles, data.roles)}</td>
            <td>{status(item)}{item.runId && <small>Run: {item.runId}</small>}</td><td><button disabled={busy} onClick={() => openReview(item)}>Edit</button></td>
          </tr>;
        })}{!visible.length && <tr><td colSpan={9}>No matching objects.</td></tr>}</tbody>
      </table></div>
      <div className={styles.controls}>
        <button disabled={!activePage} onClick={() => setPage(activePage - 1)}>Previous</button>
        <span>Page {activePage + 1} of {pageCount}</span>
        <button disabled={activePage + 1 >= pageCount} onClick={() => setPage(activePage + 1)}>Next</button>
      </div>
      <details><summary>Recent catalog activity</summary>
        <ul>{data.history.map(event => <li key={event.id}>
          {new Date(event.created_at).toLocaleString()} · {event.action.replace(/_/g, " ")} · {event.entity_id}
        </li>)}</ul>
        {!data.history.length && <p>No catalog activity recorded yet.</p>}
      </details>
      {edit && <form onSubmit={review} className={styles.editor}>
        <h2 ref={reviewHeading} tabIndex={-1}>{edit.item.version === 0 ? "Classify" : "Review"} {qualified(edit.item)}</h2>
        {edit.item.draft && <p>AI draft: {edit.item.draft.reason}</p>}
        {(["factories", "divisions", "roles"] as const).map(field => <label key={field}>{tagFields[field]}
          <select multiple size={5} value={edit.tags[field].map(String)} onChange={e => {
            const ids = Array.from(e.currentTarget.selectedOptions, option => Number(option.value));
            setEdit(old => old && ({ ...old, tags: { ...old.tags, [field]: ids } }));
          }}>{data[field].map(c => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}</select>
        </label>)}
        <label>Review note <textarea required maxLength={600} value={edit.tags.reason} onChange={e => {
          const reason = e.currentTarget.value;
          setEdit(old => old && ({ ...old, tags: { ...old.tags, reason } }));
        }} /></label>
        <div className={styles.controls}><button disabled={busy}>{edit.item.version === 0 ? "Save classification" : "Save reviewed tags"}</button>
          <button type="button" disabled={busy} onClick={() => setEdit(undefined)}>Cancel</button></div>
      </form>}
    </>}
  </section>;
}

