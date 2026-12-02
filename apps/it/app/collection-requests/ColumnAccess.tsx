"use client";

import { useState, type FormEvent } from "react";
import { Button, Panel } from "@factory_ai/ui";
import styles from "./collection.module.css";

export type RequestColumn = { id: number; name: string; readable: boolean };
type Decision = "approved" | "rejected" | "verified";
export type AccessRequest = {
  id: string;
  object: { schemaName: string; name: string; kind: "table" | "view" };
  columns: { id: number; name: string }[];
  reason: string;
  status: "requested" | Decision;
  timeline: { status: "requested" | Decision; actor: { userId: number; name: string }; at: string }[];
};

export function AccessRequestForm({ columns, submit }: {
  columns: RequestColumn[];
  submit: (ids: number[], reason: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function requestAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !selected.length) return;
    setPending(true);
    setMessage("");
    setError("");
    try {
      await submit(selected, reason);
      setMessage("Column access request added to Transaction history.");
      setSelected([]);
      setReason("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not submit the request.");
    } finally {
      setPending(false);
    }
  }

  return (
    <details className={styles.accessForm}>
      <summary>Request read-only column access</summary>
      <form onSubmit={requestAccess}>
        <fieldset disabled={pending}>
          <legend>Columns that need read access</legend>
          <div className={styles.columnOptions}>
            {columns.filter(column => !column.readable).map(column => (
              <label key={column.id}>
                <input type="checkbox" checked={selected.includes(column.id)}
                  onChange={event => {
                    const checked = event.target.checked;
                    setSelected(current => checked ? [...current, column.id] : current.filter(id => id !== column.id));
                  }} />
                {column.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className={styles.reason}>
          Reason for access (optional)
          <textarea rows={2} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} disabled={pending} />
        </label>
        <div><Button type="submit" disabled={pending || !selected.length}>Submit access request</Button></div>
        {message && <p role="status">{message}</p>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </form>
    </details>
  );
}

function RequestCard({ request, review }: { request: AccessRequest; review: (decision: Decision) => Promise<void> }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function decide(decision: Decision) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await review(decision);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update the request.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel className={styles.run}>
      <div className={styles.heading}>
        <h4>{request.object.schemaName}.{request.object.name} ({request.object.kind})</h4>
        <strong className={styles.status} data-status={request.status}>
          {request.status === "requested" ? "Pending IT approval" : request.status}
        </strong>
      </div>
      <p><strong>Requested columns</strong> {request.columns.map(column => column.name).join(", ")}</p>
      {request.reason && <p><strong>Reason</strong> {request.reason}</p>}
      <ol className={styles.accessTimeline}>
        {request.timeline.map(event => (
          <li key={event.status}>
            <strong className={styles.status}>{event.status}</strong> by {event.actor.name} (#{event.actor.userId}){" "}
            <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time>
          </li>
        ))}
      </ol>
      {request.status === "requested" && (
        <div className={styles.accessActions}>
          <Button type="button" onClick={() => decide("approved")} disabled={pending}>Approve</Button>
          <Button type="button" variant="secondary" onClick={() => decide("rejected")} disabled={pending}>Reject</Button>
        </div>
      )}
      {request.status === "approved" && (
        <div className={styles.accessActions}>
          <p>Awaiting DBA grant. A DBA can grant SELECT on the approved columns to the DB1 reader.</p>
          <Button type="button" onClick={() => decide("verified")} disabled={pending}>Verify SQL access</Button>
        </div>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <small className={styles.hint}>Access request {request.id}</small>
    </Panel>
  );
}

export function AccessRequestHistory({ requests, review }: {
  requests: AccessRequest[];
  review: (id: string, decision: Decision) => Promise<void>;
}) {
  if (!requests.length) return null;
  return (
    <section aria-labelledby="access-history" className={styles.accessHistory}>
      <h3 id="access-history">DB1 column access requests</h3>
      {requests.map(item => <RequestCard key={item.id} request={item} review={decision => review(item.id, decision)} />)}
    </section>
  );
}
