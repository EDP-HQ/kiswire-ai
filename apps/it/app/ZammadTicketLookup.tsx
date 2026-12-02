"use client";

import type { ZammadTicketSummary } from "@factory_ai/types";
import { Button, FormField, Panel } from "@factory_ai/ui";
import { FormEvent, useState } from "react";
import styles from "./ZammadTicketLookup.module.css";

export default function ZammadTicketLookup() {
  const [number, setNumber] = useState("");
  const [ticket, setTicket] = useState<ZammadTicketSummary | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setTicket(null);
    setPending(true);
    try {
      const response = await fetch(`/api/zammad/tickets/${encodeURIComponent(number.trim())}/summary`, {
        cache: "no-store",
      });
      if (response.redirected || response.status === 401) {
        setError("Your session expired. Sign in again and retry.");
      } else if (response.status === 403) {
        setError("Ticket summaries are available to IT administrators.");
      } else {
        const data = await response.json();
        if (response.ok) setTicket(data);
        else setError(typeof data.message === "string" ? data.message : "Ticket lookup failed. Try again.");
      }
    } catch {
      setError("Ticket lookup is temporarily unavailable. Try again shortly.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel className={styles.panel} aria-labelledby="ticket-lookup-heading">
      <h2 id="ticket-lookup-heading">Zammad ticket summary</h2>
      <form className={styles.controls} onSubmit={lookup}>
        <FormField label="Ticket number">
          <input type="text" inputMode="numeric" pattern="[0-9]{1,32}"
            maxLength={32} required placeholder="6713452" value={number} disabled={pending}
            onChange={(event) => setNumber(event.target.value)} />
        </FormField>
        <Button type="submit" disabled={pending}>Get summary</Button>
      </form>
      {pending && <p role="status">Looking up the ticket…</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {ticket && (
        <article className={styles.result} aria-live="polite">
          <h3>#{ticket.number} · {ticket.title}</h3>
          <dl className={styles.meta}>
            <div><dt>Status</dt><dd>{ticket.state ?? "Unavailable"}</dd></div>
            <div><dt>Group</dt><dd>{ticket.group ?? "Unavailable"}</dd></div>
            <div><dt>Owner</dt><dd>{ticket.owner ?? "Unavailable"}</dd></div>
          </dl>
          <h4>Original request</h4>
          <p>{ticket.request ?? "No text was available for this request."}</p>
          {ticket.latestUpdate && <><h4>Latest update</h4><p>{ticket.latestUpdate}</p></>}
          <a href={ticket.url} target="_blank" rel="noreferrer">Open ticket in Zammad</a>
        </article>
      )}
    </Panel>
  );
}
