"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import styles from "../factories/factories.module.css";

type Pair = { factoryId: number; divisionId: number };
type Choice = { id: number; code: string; name: string; active: boolean };
type Directory = { factories: Choice[]; divisions: Choice[]; links: Pair[] };
type Draft = { factoryId: string; divisionId: string; original?: Pair };

const endpoint = "/api/factory-divisions";

async function request<T>(method = "GET", input?: Pair, original?: Pair, signal?: AbortSignal): Promise<T> {
  const url = original ? `${endpoint}?factoryId=${original.factoryId}&divisionId=${original.divisionId}` : endpoint;
  const response = await fetch(url, {
    method, signal, cache: "no-store",
    ...(input && { headers: { "Content-Type": "application/json", "X-Jarvis-Factory-Divisions": "1" }, body: JSON.stringify(input) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "Factory Divisions is unavailable.");
  return result;
}

export function FactoryDivisionDirectory({ initialFactory }: { initialFactory: string }) {
  const [directory, setDirectory] = useState<Directory>();
  const [factoryFilter, setFactoryFilter] = useState(initialFactory);
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void request<Directory>("GET", undefined, undefined, controller.signal).then(setDirectory)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, []);

  function openForm(original?: Pair) {
    setError(""); setNotice("");
    setDraft({ original, factoryId: original ? String(original.factoryId) : currentFactory ? String(currentFactory.id) : "",
      divisionId: original ? String(original.divisionId) : "" });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.factoryId || !draft.divisionId || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const pair = { factoryId: Number(draft.factoryId), divisionId: Number(draft.divisionId) };
      await request(draft.original ? "PATCH" : "POST", pair, draft.original);
      setNotice(draft.original ? "Factory division updated." : "Factory division added.");
      setDraft(undefined);
      setFactoryFilter(String(pair.factoryId));
      setDirectory(await request<Directory>());
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save factory division."); }
    finally { setBusy(false); }
  }

  const factories = directory?.factories ?? [];
  const divisions = directory?.divisions ?? [];
  const currentFactory = factories.find(choice => String(choice.id) === factoryFilter);
  const chosenFactory = factories.find(choice => String(choice.id) === draft?.factoryId);
  const chosenDivision = divisions.find(choice => String(choice.id) === draft?.divisionId);
  const links = directory?.links.filter(link => !currentFactory || link.factoryId === currentFactory.id) ?? [];
  const samePair = draft?.original && String(draft.original.factoryId) === draft.factoryId && String(draft.original.divisionId) === draft.divisionId;

  return <section className={styles.directory} aria-label="Factory division directory">
    <p>Link a division to a factory so it can be selected in Database Assignments and Users &amp; Roles.</p>
    <div className={styles.toolbar}>
      <Link href="/factories">Manage factories</Link>
      <Link href="/divisions">Manage divisions</Link>
      <button type="button" onClick={() => openForm()} disabled={!directory || busy || !!draft}>Add factory division</button>
      {notice && <span role="status">{notice}</span>}
    </div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!directory && !error && <p role="status">Loading factory divisions…</p>}
    {draft && <form className={styles.form} onSubmit={save}>
      <h2>{draft.original ? "Edit factory division" : "Add factory division"}</h2>
      <fieldset className={styles.fields} disabled={busy}>
        <label>Factory<select required value={draft.factoryId} onChange={event => setDraft({ ...draft, factoryId: event.target.value })}>
          <option value="">Select a factory</option>
          {factories.map(factory => <option key={factory.id} value={factory.id} disabled={!factory.active}>
            {factory.name} ({factory.code}){!factory.active && " · Inactive"}
          </option>)}
        </select></label>
        <label>Division<select required value={draft.divisionId} onChange={event => setDraft({ ...draft, divisionId: event.target.value })}>
          <option value="">Select a division</option>
          {divisions.map(division => <option key={division.id} value={division.id} disabled={!division.active}>
            {division.name} ({division.code}){!division.active && " · Inactive"}
          </option>)}
        </select></label>
      </fieldset>
      <div className={styles.actions}>
        <button type="submit" disabled={busy || !chosenFactory?.active || !chosenDivision?.active || !!samePair}>Save factory division</button>
        <button type="button" disabled={busy} onClick={() => { setDraft(undefined); setError(""); }}>Cancel</button>
      </div>
    </form>}
    {directory && <>
      <label>Filter by factory <select value={currentFactory ? factoryFilter : ""} onChange={event => setFactoryFilter(event.target.value)}>
        <option value="">All factories</option>
        {factories.map(factory => <option key={factory.id} value={factory.id}>{factory.name} ({factory.code})</option>)}
      </select></label>
      <div className={styles.tableWrap}><table className={styles.table} aria-label="Factory divisions">
        <thead><tr><th scope="col">Factory</th><th scope="col">Division</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>{links.map(link => {
          const factory = factories.find(choice => choice.id === link.factoryId);
          const division = divisions.find(choice => choice.id === link.divisionId);
          return <tr key={`${link.factoryId}:${link.divisionId}`}>
            <th scope="row">{factory?.name}</th><td>{division?.name}</td><td>{factory?.active && division?.active ? "Active" : "Inactive"}</td>
            <td><button type="button" disabled={busy || !!draft} aria-label={`Edit ${factory?.name} ${division?.name}`} onClick={() => openForm(link)}>Edit</button></td>
          </tr>;
        })}{!links.length && <tr><td colSpan={4}>No factory divisions configured.</td></tr>}</tbody>
      </table></div>
    </>}
  </section>;
}
