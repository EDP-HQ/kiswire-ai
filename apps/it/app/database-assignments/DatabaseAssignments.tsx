"use client";

import Link from "next/link";
import { Button, Panel } from "@factory_ai/ui";
import { useEffect, useState, type FormEvent } from "react";
import styles from "./assignments.module.css";

type Choice = { id: number; name: string; code: string };
type Assignment = { id: number; databaseName: string; factoryName: string; divisionName: string };
type Directory = { databases: string[]; factories: (Choice & { divisions: Choice[] })[]; assignments: Assignment[] };

const endpoint = "/api/database-assignments";

async function request<T>(method = "GET", id?: number, input?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(id ? `${endpoint}?id=${id}` : endpoint, {
    method, signal, cache: "no-store",
    headers: method === "GET" ? undefined : { "X-JARVIS-Assignments": "1", "Content-Type": "application/json" },
    body: input ? JSON.stringify(input) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "Database Assignments is unavailable.");
  return result;
}

export function DatabaseAssignments() {
  const [data, setData] = useState<Directory>();
  const [databaseName, setDatabaseName] = useState("");
  const [factoryId, setFactoryId] = useState("");
  const [divisionId, setDivisionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void request<Directory>("GET", undefined, undefined, controller.signal)
      .then(setData).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, []);

  const selectedFactory = data?.factories.find(factory => String(factory.id) === factoryId);
  const divisions = selectedFactory?.divisions ?? [];
  const missingDivisions = selectedFactory && divisions.length === 0;

  async function update(method: "GET" | "POST" | "DELETE", id?: number) {
    setBusy(true); setError(""); setNotice("");
    try {
      if (method === "POST") {
        await request(method, undefined, { databaseName, factoryId: Number(factoryId), divisionId: Number(divisionId) });
        setNotice("Assignment saved.");
      }
      if (method === "DELETE") {
        await request(method, id);
        setNotice("Assignment removed.");
      }
      setData(await request<Directory>());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Request failed.");
    } finally { setBusy(false); }
  }

  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy && databaseName && factoryId && divisionId) void update("POST");
  }

  return <div className={styles.page}>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!data ? <Button type="button" disabled={busy} onClick={() => void update("GET")}>Reload assignments</Button> : <>
      <Panel className={styles.section} aria-labelledby="assign-database-heading">
        <h2 id="assign-database-heading">Assign a database</h2>
        <p>Record which factory and division use a DB1 database. Assignments do not grant database access.</p>
        <form className={styles.form} onSubmit={assign}>
          <label>Database<select required value={databaseName} disabled={busy} onChange={event => setDatabaseName(event.target.value)}>
            <option value="">Select a database</option>
            {data.databases.map(name => <option key={name}>{name}</option>)}
          </select></label>
          <label>Factory<select required value={factoryId} disabled={busy} onChange={event => {
            setFactoryId(event.target.value); setDivisionId("");
          }}>
            <option value="">Select a factory</option>
            {data.factories.map(factory => <option key={factory.id} value={factory.id}>{factory.name} ({factory.code})</option>)}
          </select></label>
          <label>Division<select required value={divisionId} disabled={busy || !divisions.length}
            aria-describedby={missingDivisions ? "missing-factory-divisions" : undefined} onChange={event => setDivisionId(event.target.value)}>
            <option value="">{missingDivisions ? "No active divisions" : "Select a division"}</option>
            {divisions.map(division => <option key={division.id} value={division.id}>{division.name}</option>)}
          </select></label>
          <Button type="submit" disabled={busy || !databaseName || !factoryId || !divisionId}>Assign database</Button>
        </form>
        {missingDivisions && <p id="missing-factory-divisions" role="status">
          {selectedFactory.name} has no active divisions configured. <Link href={`/factory-divisions?factory=${selectedFactory.id}`}>Manage factory divisions</Link>
        </p>}
      </Panel>
      <Panel className={styles.section} aria-labelledby="database-assignments-heading">
        <h2 id="database-assignments-heading">Saved assignments</h2>
        {data.assignments.length ? <div className={styles.scroll}><table>
          <thead><tr><th scope="col">Database</th><th scope="col">Factory</th><th scope="col">Division</th><th scope="col">Action</th></tr></thead>
          <tbody>{data.assignments.map(row => <tr key={row.id}>
            <th scope="row">{row.databaseName}</th><td>{row.factoryName}</td><td>{row.divisionName}</td>
            <td><Button type="button" disabled={busy} aria-label={`Remove ${row.databaseName} assignment for ${row.factoryName} ${row.divisionName}`}
              onClick={() => void update("DELETE", row.id)}>Remove</Button></td>
          </tr>)}</tbody>
        </table></div> : <p>No database assignments yet.</p>}
      </Panel>
    </>}
  </div>;
}
