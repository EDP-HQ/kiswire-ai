"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import styles from "./factories.module.css";

type Factory = { id: number; code: string; name: string; db_name: string | null; sign_in_group_id: string | null; is_active: boolean };
type FactoryPage = { items: Factory[]; nextOffset: number | null };

async function factoryRequest<T>(path: string, method = "GET", body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/factories${path}`, {
    method,
    signal,
    ...(body && {
      headers: { "Content-Type": "application/json", "X-Jarvis-Factories": "1" },
      body: JSON.stringify(body),
    }),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(response.status === 409 && result.message === "Record already exists" ? "A factory with this code already exists." :
      result.message ?? "Factory management is unavailable.");
  }
  return result;
}

export function FactoryDirectory() {
  const [page, setPage] = useState<FactoryPage>();
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<Factory>();
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [writeError, setWriteError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setPage(undefined);
    setLoadError("");
    factoryRequest<FactoryPage>(`?offset=${offset}`, "GET", undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setPage(data); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [offset, revision]);

  function openForm(factory: Factory) {
    setDraft(factory);
    setWriteError("");
    setNotice("");
  }

  async function write(factory: Factory, body: object, success: string) {
    setSaving(true);
    setWriteError("");
    setNotice("");
    try {
      await factoryRequest(factory.id ? `/${factory.id}` : "", factory.id ? "PATCH" : "POST", body);
      setDraft(undefined);
      setNotice(success);
      setRevision(value => value + 1);
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : "Could not save the factory.");
    } finally {
      setSaving(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving) return;
    const { id, code, name, db_name, sign_in_group_id } = draft;
    void write(draft, { ...(!id && { code: code.trim() }), name: name.trim(), db_name: db_name?.trim() || null,
      sign_in_group_id: sign_in_group_id || null },
      id ? "Factory updated." : "Factory added.");
  }

  function changeStatus(factory: Factory) {
    if (factory.is_active && !window.confirm(`Deactivate ${factory.name}? It will be hidden from the sign-in dropdown and from new assignments in Users & Roles.`)) return;
    void write(factory, { is_active: !factory.is_active }, factory.is_active ? "Factory deactivated." : "Factory reactivated.");
  }

  return (
    <section className={styles.directory} aria-label="Factory directory">
      <div className={styles.toolbar}>
        <button type="button" disabled={!page || saving || !!draft}
          onClick={() => openForm({ id: 0, code: "", name: "", db_name: null, sign_in_group_id: null, is_active: true })}>Add factory</button>
        <Link href="/factory-divisions">Manage factory divisions</Link>
        {notice && <span role="status">{notice}</span>}
      </div>
      {loadError && <p role="alert" className={styles.error}>{loadError} <button onClick={() => setRevision(value => value + 1)}>Retry</button></p>}
      {writeError && <p role="alert" className={styles.error}>{writeError}</p>}
      {draft && (
        <form className={styles.form} onSubmit={save}>
          <h2>{draft.id ? `Edit ${draft.code}` : "Add factory"}</h2>
          <fieldset className={styles.fields} disabled={saving}>
            <label>Factory code<input autoFocus={!draft.id} required maxLength={10} readOnly={!!draft.id}
              value={draft.code} onChange={event => setDraft({ ...draft, code: event.target.value.toUpperCase() })} /></label>
            <label>Factory name<input autoFocus={!!draft.id} required maxLength={200}
              value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
            <label>Database name<input maxLength={100}
              value={draft.db_name ?? ""} onChange={event => setDraft({ ...draft, db_name: event.target.value })} /></label>
            <label>Sign-in Group ID<input inputMode="numeric" pattern="[0-9]{2}" maxLength={2}
              aria-describedby="factory-group-help" value={draft.sign_in_group_id ?? ""}
              onChange={event => setDraft({ ...draft, sign_in_group_id: event.target.value })} /></label>
          </fieldset>
          <p id="factory-group-help">Use the factory’s two-digit Group ID. An inactive factory keeps its ID until you clear it. Leave the field blank to hide this factory from sign-in.</p>
          <div className={styles.actions}>
            <button type="submit" disabled={saving || !draft.name.trim() || !draft.code.trim()}>{saving ? "Saving…" : "Save factory"}</button>
            <button type="button" disabled={saving} onClick={() => { setDraft(undefined); setWriteError(""); }}>Cancel</button>
          </div>
        </form>
      )}
      {!page && !loadError && <p role="status">Loading factories…</p>}
      {page && (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table} aria-label="Factories">
              <thead><tr><th scope="col">Code</th><th scope="col">Factory name</th><th scope="col">Database name</th><th scope="col">Sign-in Group ID</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
              <tbody>
                {page.items.map(factory => (
                  <tr key={factory.id}>
                    <th scope="row">{factory.code}</th><td>{factory.name}</td><td>{factory.db_name || "—"}</td>
                    <td>{factory.sign_in_group_id || "—"}</td>
                    <td>{factory.is_active ? "Active" : "Inactive"}</td>
                    <td><div className={styles.actions}>
                      <button type="button" aria-label={`Edit ${factory.code}`} disabled={saving || !!draft} onClick={() => openForm(factory)}>Edit</button>
                      <Link href={`/factory-divisions?factory=${factory.id}`} aria-label={`Manage divisions for ${factory.code}`}>Divisions</Link>
                      <button type="button" aria-label={`${factory.is_active ? "Deactivate" : "Reactivate"} ${factory.code}`}
                        disabled={saving || !!draft} onClick={() => changeStatus(factory)}>{factory.is_active ? "Deactivate" : "Reactivate"}</button>
                    </div></td>
                  </tr>
                ))}
                {!page.items.length && <tr><td colSpan={6}>No factories found.</td></tr>}
              </tbody>
            </table>
          </div>
          {(offset > 0 || page.nextOffset !== null) && (
            <div className={styles.actions} aria-label="Factory pages">
              <button type="button" disabled={offset === 0 || saving || !!draft} onClick={() => setOffset(offset - 25)}>Previous</button>
              <button type="button" disabled={page.nextOffset === null || saving || !!draft} onClick={() => setOffset(page.nextOffset ?? offset)}>Next</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
