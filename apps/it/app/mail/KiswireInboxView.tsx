"use client";

import type { FactoryInbox, FactoryMailItem, FactoryMailMessage } from "@factory_ai/types";
import { Button } from "@factory_ai/ui";
import { useState } from "react";
import styles from "./inbox.module.css";

const inboxUrl = "/api/mail/inbox";
const receivedDate = new Intl.DateTimeFormat("en-MY", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur",
});

export default function KiswireInboxView() {
  const [inbox, setInbox] = useState<FactoryInbox | null>(null);
  const [message, setMessage] = useState<FactoryMailMessage | null>(null);
  const [pending, setPending] = useState<"inbox" | "message" | null>(null);
  const [error, setError] = useState("");

  async function load<T>(url: string, operation: "inbox" | "message", apply: (data: T) => void) {
    setPending(operation);
    setError("");
    setMessage(null);
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (response.redirected || response.status === 401) {
        setError("Your session expired. Sign in again and retry.");
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        setError(typeof data.message === "string" ? data.message : "Kiswire mail is temporarily unavailable.");
        return;
      }
      apply(data);
    } catch {
      setError("Kiswire mail is temporarily unavailable. Try again shortly.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className={styles.inbox}>
      <div className={styles.toolbar}>
        <span>Latest 25 Inbox messages · Malaysia time</span>
        <Button type="button" disabled={pending !== null}
          onClick={() => {
            setInbox(null);
            void load<FactoryInbox>(inboxUrl, "inbox", setInbox);
          }}>
          {inbox ? "Refresh Inbox" : "Load Inbox"}
        </Button>
      </div>
      {pending && <p role="status">{pending === "inbox" ? "Loading Inbox…" : "Loading message…"}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {inbox && !inbox.messages.length && <p>Your Inbox is empty.</p>}
      {inbox && inbox.messages.length > 0 && (
        <div className={styles.columns}>
          <ul className={styles.messages} aria-label="Recent emails">
            {inbox.messages.map((item) => (
              <li key={item.uid}>
                <button type="button" className={styles.messageButton} disabled={pending !== null}
                  aria-pressed={message?.uid === item.uid}
                  onClick={() => void load<FactoryMailMessage>(
                    `${inboxUrl}/${inbox.uidValidity}/${item.uid}`, "message", setMessage,
                  )}>
                  <strong>{item.subject}</strong>
                  <span>{item.sender ?? "Unknown sender"}</span>
                  <span>{formatDate(item)}{item.unread ? " · Unread" : ""}</span>
                </button>
              </li>
            ))}
          </ul>
          {message && (
            <article className={styles.preview} aria-labelledby="selected-message">
              <h2 id="selected-message">{message.subject}</h2>
              <p>{message.sender ?? "Unknown sender"} · {formatDate(message)}</p>
              <div className={styles.body}>{message.body ?? "No supported text body is available."}</div>
              {message.truncated && <p>Preview shortened. Open the full message in webmail.</p>}
            </article>
          )}
        </div>
      )}
      <p><a href="https://mail.kiswiresea.com" target="_blank" rel="noreferrer">Open Kiswire webmail</a></p>
    </div>
  );
}

function formatDate(item: FactoryMailItem) {
  return item.receivedAt ? receivedDate.format(new Date(item.receivedAt)) : "Unknown date";
}
