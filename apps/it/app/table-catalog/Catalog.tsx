"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./catalog.module.css";

type Choice = { id: number; code: string; name: string };
type Tag = { factories: number[]; divisions: number[]; roles: number[]; reason: string };
type Item = { key: string; name: string; schemaName: string; databaseName: string;
  runId: string | null; draft: Tag | null; reviewed: Tag | null; version: number };
type Data = { items: Item[]; factories: Choice[]; divisions: Choice[]; roles: Choice[];
  history: { id: number; action: string; entity_id: string; created_at: string }[] };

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
  const result = await fetch(action ? api + "?action=" + action : api, {
    cache: "no-store", ...(action && { method: "POST", body: JSON.stringify(input),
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
  const [factory, setFactory] = useState("");
  const [division, setDivision] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  const [edit, setEdit] = useState<{ item: Item; tags: Tag }>();
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const editingKey = edit?.item.key;
  const load = async () => { setData(await request<Data>()); };
  const fail = (reason: unknown) => setError(reason instanceof Error ? reason.message : "Request failed.");
  useEffect(() => { void load().catch(fail); return () => { stop.current = true; }; }, []);
  useEffect(() => { if (editingKey) reviewHeading.current?.focus(); }, [editingKey]);
  const databases = [...new Set(data?.items.map(item => item.databaseName))].sort();
  const filtered = (data?.items ?? []).filter(item => {
    const tags = item.reviewed ?? item.draft;
    return (!query.trim() || qualified(item).toLowerCase().includes(query.trim().toLowerCase())) &&
      (!filter || status(item) === filter) && (!database || item.databaseName === database) &&
      (!factory || tags?.factories.includes(+factory)) && (!division || tags?.divisions.includes(+division)) &&
      (!role || tags?.roles.includes(+role));
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const activePage = Math.min(page, pageCount - 1);
  const pending = filtered.filter(i => !i.draft);
  const selectedPending = pending.filter(i => selected.includes(i.key));
  const visible = filtered.slice(activePage * pageSize, (activePage + 1) * pageSize);

  async function classify(items: Item[]) {
    if (!items.length || busy) return;
    setBusy(true); setError(""); stop.current = false;
    let saved = 0, lastId = "";
    let failed = false;
    let batchSize = initialBatchSize;
    try {
      for (let offset = 0; offset < items.length && !stop.current;) {
        const batch = items.slice(offset, offset + batchSize);
        setNotice("Classifying " + (offset + 1) + "–" + (offset + batch.length) + " of " + items.length + " tables…");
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
      setData(old => old && ({ ...old, items: old.items.map(i => i.key === edit.item.key ? { ...i, ...result } : i) }));
      setNotice("Review saved for " + qualified(edit.item) + "."); setEdit(undefined);
    } catch (reason) { fail(reason); } finally { setBusy(false); }
  }

  const openReview = (item: Item) => {
    const tags = item.reviewed ?? item.draft;
    if (!tags || !data) return;
    setEdit({ item, tags: { ...tags,
      factories: tags.factories.filter(id => data.factories.some(c => c.id === id)),
      divisions: tags.divisions.filter(id => data.divisions.some(c => c.id === id)),
      roles: tags.roles.filter(id => data.roles.some(c => c.id === id)),
    } });
  };

  return <section className={styles.catalog}>
    <p>Classify visible DB1 tables using metadata only. Review tags before relying on them. Tags never grant access.</p>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!data ? <button disabled={busy} onClick={() => { setError(""); void load().catch(fail); }}>Reload catalog</button> : <>
      <div className={styles.controls}>
        <label>Find table <input value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} /></label>
        <label>Status <select value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }}>
          <option value="">All statuses</option><option>Not classified</option><option>AI draft</option><option>Reviewed</option>
        </select></label>
        <label>Database <select value={database} onChange={e => { setDatabase(e.target.value); setPage(0); }}>
          <option value="">All databases</option>{databases.map(name => <option key={name}>{name}</option>)}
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
        <button disabled={busy || !selectedPending.length || !!edit} onClick={() => void classify(selectedPending)}>AI sort selected ({selectedPending.length})</button>
        <button disabled={busy || !pending.length || !!edit} onClick={() => void classify(pending)}>AI sort matching unclassified ({pending.length})</button>
        {busy && !edit && <button onClick={() => { stop.current = true; }}>Stop after this batch</button>}
        <button disabled={busy} onClick={() => { setError(""); void load().catch(fail); }}>Refresh</button>
      </div>
      <p>{filtered.length} of {data.items.length} visible tables · {data.items.filter(i => i.reviewed).length} reviewed</p>
      <div className={styles.scroll}><table>
        <thead><tr><th scope="col">Select</th><th scope="col">Database</th><th scope="col">Table</th><th scope="col">Factories</th><th scope="col">Divisions</th><th scope="col">Roles</th><th scope="col">Status</th><th scope="col">Review</th></tr></thead>
        <tbody>{visible.map(item => {
          const tag = item.reviewed ?? item.draft;
          return <tr key={item.key}>
            <td><input type="checkbox" aria-label={"Select " + qualified(item)} disabled={busy || !!item.draft}
              checked={selected.includes(item.key)} onChange={e => {
                const checked = e.currentTarget.checked;
                setSelected(old => checked ? [...old, item.key] : old.filter(key => key !== item.key));
              }} /></td>
            <td>{item.databaseName}</td><th scope="row">{item.schemaName}.{item.name}{tag && <small>{tag.reason}</small>}</th>
            <td>{labels(tag?.factories, data.factories)}</td><td>{labels(tag?.divisions, data.divisions)}</td>
            <td>{labels(tag?.roles, data.roles)}</td>
            <td>{status(item)}{item.runId && <small>Run: {item.runId}</small>}</td><td><button disabled={busy || !item.draft} onClick={() => openReview(item)}>Edit</button></td>
          </tr>;
        })}{!visible.length && <tr><td colSpan={8}>No matching tables.</td></tr>}</tbody>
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
        <h2 ref={reviewHeading} tabIndex={-1}>Review {qualified(edit.item)}</h2>
        <p>AI draft: {edit.item.draft?.reason}</p>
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
        <div className={styles.controls}><button disabled={busy}>Save reviewed tags</button>
          <button type="button" disabled={busy} onClick={() => setEdit(undefined)}>Cancel</button></div>
      </form>}
    </>}
  </section>;
}

