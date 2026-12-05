"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import styles from "../factories/factories.module.css";

type Division = { id: number; code: string; name: string; ui_port: number | null; is_active: boolean };
type Directory = { items: Division[]; nextOffset: number | null };
type Draft = Omit<Division, "ui_port"> & { port: string };

async function request<T>(path: string, method = "GET", body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/divisions${path}`, {
    method, signal, cache: "no-store",
    ...(body && { headers: { "Content-Type": "application/json", "X-Jarvis-Divisions": "1" }, body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 409 && result.message === "Record already exists") throw new Error("A division with this code already exists.");
    throw new Error(typeof result.message === "string" ? result.message : "Division management is unavailable.");
  }
  return result;
}

export function DivisionDirectory() {
  const [directory, setDirectory] = useState<Directory>();
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setDirectory(undefined); setLoadError("");
    void request<Directory>(`?offset=${offset}`, "GET", undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setDirectory(result); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [offset, revision]);

  function openForm(division?: Division) {
    setNotice(""); setSaveError("");
    setDraft(division ? { id: division.id, code: division.code, name: division.name, is_active: division.is_active,
      port: division.ui_port == null ? "" : String(division.ui_port) } : { id: 0, code: "", name: "", port: "", is_active: true });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy || !draft.code.trim() || !draft.name.trim()) return;
    const port = draft.port === "" ? null : Number(draft.port);
    if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) {
      setSaveError("Enter a UI port from 1 to 65535, or leave it blank.");
      return;
    }
    setBusy(true); setSaveError("");
    try {
      await request(draft.id ? `/${draft.id}` : "", draft.id ? "PATCH" : "POST", {
        ...(!draft.id && { code: draft.code.trim() }), name: draft.name.trim(), ui_port: port, is_active: draft.is_active,
      });
      setNotice(draft.id ? "Division updated." : "Division added.");
      setDraft(undefined);
      setRevision(value => value + 1);
    } catch (reason) { setSaveError(reason instanceof Error ? reason.message : "Could not save the division."); }
    finally { setBusy(false); }
  }

  return <section className={styles.directory} aria-label="Division directory">
    <div className={styles.toolbar}>
      <button type="button" disabled={!directory || busy || !!draft} onClick={() => openForm()}>Add division</button>
      <Link href="/factory-divisions">Manage factory divisions</Link>
      {notice && <span role="status">{notice}</span>}
    </div>
    {loadError && <p role="alert" className={styles.error}>{loadError} <button type="button" onClick={() => setRevision(value => value + 1)}>Retry</button></p>}
    {saveError && <p role="alert" className={styles.error}>{saveError}</p>}
    {!directory && !loadError && <p role="status">Loading divisions…</p>}
    {draft && <form className={styles.form} onSubmit={save}>
      <h2>{draft.id ? `Edit ${draft.name}` : "Add division"}</h2>
      <fieldset className={styles.fields} disabled={busy}>
        <label>Division code<input autoFocus={!draft.id} value={draft.code} readOnly={!!draft.id} required maxLength={30}
          onChange={event => setDraft({ ...draft, code: event.target.value.toUpperCase() })} /></label>
        <label>Division name<input autoFocus={!!draft.id} value={draft.name} required maxLength={200}
          onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>UI port (optional)<input type="number" min={1} max={65535} step={1} value={draft.port}
          onChange={event => setDraft({ ...draft, port: event.target.value })} /></label>
        <label>Status<select value={draft.is_active ? "active" : "inactive"}
          onChange={event => setDraft({ ...draft, is_active: event.target.value === "active" })}>
          <option value="active">Active</option><option value="inactive">Inactive</option>
        </select></label>
      </fieldset>
      <div className={styles.actions}>
        <button type="submit" disabled={busy || !draft.code.trim() || !draft.name.trim()}>{busy ? "Saving…" : "Save division"}</button>
        <button type="button" disabled={busy} onClick={() => { setDraft(undefined); setSaveError(""); }}>Cancel</button>
      </div>
    </form>}
    {directory && <>
      <div className={styles.tableWrap}><table className={styles.table} aria-label="Divisions">
        <thead><tr><th scope="col">Code</th><th scope="col">Division name</th><th scope="col">UI port</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>{directory.items.map(division => <tr key={division.id}>
          <th scope="row">{division.code}</th><td>{division.name}</td><td>{division.ui_port ?? "—"}</td>
          <td>{division.is_active ? "Active" : "Inactive"}</td>
          <td><button type="button" aria-label={`Edit ${division.name}`} disabled={busy || !!draft} onClick={() => openForm(division)}>Edit</button></td>
        </tr>)}{!directory.items.length && <tr><td colSpan={5}>No divisions found.</td></tr>}</tbody>
      </table></div>
      {(offset > 0 || directory.nextOffset !== null) && <div className={styles.actions} aria-label="Division pages">
        <button type="button" disabled={!offset || busy || !!draft} onClick={() => setOffset(Math.max(offset - 25, 0))}>Previous</button>
        <button type="button" disabled={directory.nextOffset === null || busy || !!draft}
          onClick={() => setOffset(directory.nextOffset ?? offset)}>Next</button>
      </div>}
    </>}
  </section>;
}
