"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Button } from "@factory_ai/ui";
import styles from "./login-form.module.css";

type Status = "Online" | "Ready" | "Unavailable" | "Unknown";
type Services = Record<"jarvis" | "api" | "ollama", Status>;

const services = [
  { key: "jarvis", name: "Jarvis", description: "Chat service" },
  { key: "api", name: "API", description: "Sign-in and Hub data" },
  { key: "ollama", name: "Ollama", description: "Configured AI model" },
] as const;

const unknown: Services = { jarvis: "Unknown", api: "Unknown", ollama: "Unknown" };

export function ServiceStatus({ children }: { children: ReactNode }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Services>();

  useEffect(() => {
    if (!open) return;
    let current = true;
    async function checkStatus() {
      try {
        const response = await fetch("/api/service-status", {
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        const result = response.ok ? await response.json() : unknown;
        if (current) setStatus(result);
      } catch {
        if (current) setStatus(unknown);
      }
    }
    void checkStatus();
    return () => { current = false; };
  }, [open]);

  return (
    <div className={styles.signInActions}>
      <div className={styles.actionRow}>
        {children}
        <Button type="button" variant="secondary" className={styles.infoButton}
          aria-label="Server status" aria-expanded={open} aria-controls={panelId}
          onClick={() => {
            if (!open) setStatus(undefined);
            setOpen(!open);
          }}>
          <span className={styles.infoIcon} aria-hidden="true">i</span>
        </Button>
      </div>
      <section className={styles.servicePanel} id={panelId} aria-label="Server status" hidden={!open}>
        <h2>Server status</h2>
        <div role="status">
          {status ? (
            <dl className={styles.serviceList}>
              {services.map(({ key, name, description }) => (
                <div key={key}>
                  <dt>{name}<span>{description}</span></dt>
                  <dd data-status={status[key]}>{status[key]}</dd>
                </div>
              ))}
            </dl>
          ) : "Checking services…"}
        </div>
      </section>
    </div>
  );
}
