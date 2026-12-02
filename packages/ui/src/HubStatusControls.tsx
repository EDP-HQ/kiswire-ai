"use client";

import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import styles from "./theme.module.css";

type Status = "online" | "ready" | "processing" | "offline" | "unknown";
type Agent = { id: string; state: "ready" | "processing" | "offline" };
type HubStatus = {
  jarvis: "online" | "offline";
  openJarvis: "online" | "offline";
  model: "ready" | "offline" | "unknown";
  agents: Agent[];
};

const offline: HubStatus = { jarvis: "offline", openJarvis: "offline", model: "unknown", agents: [] };

const statusText: Record<Status, string> = {
  online: "Online",
  ready: "Ready",
  processing: "Processing",
  offline: "Offline",
  unknown: "Checking…",
};

function StatusLabel({ state, label = statusText[state] }: { state: Status; label?: string }) {
  return <span className={styles.statusLabel}><i data-state={state} aria-hidden="true" />{label}</span>;
}

const HubStatusContext = createContext<{
  status: HubStatus | null;
  availability: "loading" | "available" | "restricted" | "unavailable";
}>({ status: null, availability: "loading" });

export function HubStatusProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [status, setStatus] = useState<HubStatus | null>(null);
  const [availability, setAvailability] = useState<"loading" | "available" | "restricted" | "unavailable">("loading");

  useEffect(() => {
    if (!enabled) {
      setStatus(null);
      setAvailability("loading");
      return;
    }
    let stopped = false;
    let nextPoll: number | undefined;
    let reconnect: number | undefined;
    let heartbeat: number | undefined;
    let request: AbortController | undefined;
    let stream: EventSource | undefined;
    let streaming = false;
    let authorized = false;

    function stop() {
      stopped = true;
      stream?.close();
      request?.abort();
      window.clearTimeout(nextPoll);
      window.clearTimeout(reconnect);
      window.clearTimeout(heartbeat);
    }

    function update(next: HubStatus) {
      if (stopped) return;
      setStatus(previous => next.openJarvis === "offline" && previous?.agents.length
        ? { ...next, agents: previous.agents.map(agent => ({ id: agent.id, state: "offline" })) }
        : next);
    }

    async function poll() {
      if (streaming || stopped) return;
      if (!document.hidden) {
        const controller = new AbortController();
        request = controller;
        const timeout = window.setTimeout(() => controller.abort(), 4500);
        try {
          const response = await fetch("/api/hub-status", { cache: "no-store", signal: controller.signal });
          if (response.status === 401 || response.status === 403) {
            if (!stopped) {
              setStatus(null);
              setAvailability("restricted");
            }
            stop();
            return;
          }
          if (!response.ok) throw new Error("Status unavailable");
          const snapshot = await response.json();
          authorized = true;
          if (!stopped) setAvailability("available");
          if (!streaming) update(snapshot);
          if (!stream && reconnect === undefined) connect();
        } catch {
          if (authorized && !streaming) update(offline);
          else if (!stopped && !authorized) setAvailability("unavailable");
        } finally {
          window.clearTimeout(timeout);
          request = undefined;
        }
      }
      if (!stopped && !streaming) nextPoll = window.setTimeout(poll, 2000);
    }

    function connect() {
      reconnect = undefined;
      if (stopped || !authorized || stream || typeof EventSource === "undefined") return;
      const events = new EventSource("/api/hub-status/events");
      stream = events;

      function recover() {
        events.close();
        window.clearTimeout(heartbeat);
        if (stopped || stream !== events) return;
        stream = undefined;
        streaming = false;
        window.clearTimeout(nextPoll);
        if (!request) void poll();
        reconnect = window.setTimeout(connect, 3000);
      }

      heartbeat = window.setTimeout(recover, 20000);
      events.onerror = recover;
      events.onmessage = (event) => {
        if (stopped || stream !== events) return;
        try {
          const { modelReady, agents } = JSON.parse(event.data);
          if (typeof modelReady !== "boolean" || !Array.isArray(agents)) return;
          streaming = true;
          window.clearTimeout(nextPoll);
          window.clearTimeout(heartbeat);
          heartbeat = window.setTimeout(recover, 20000);
          request?.abort();
          update({ jarvis: "online", openJarvis: "online", model: modelReady ? "ready" : "offline", agents });
        } catch {
          recover();
        }
      };
    }

    function refreshOnVisible() {
      if (stopped || document.hidden || request || streaming) return;
      window.clearTimeout(nextPoll);
      void poll();
    }

    void poll();
    document.addEventListener("visibilitychange", refreshOnVisible);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", refreshOnVisible);
    };
  }, [enabled]);

  return <HubStatusContext.Provider value={{ status, availability }}>{children}</HubStatusContext.Provider>;
}

export function HubServiceStatus() {
  const { status, availability } = useContext(HubStatusContext);
  if (!status) {
    return <p className={styles.serviceStatusHint}>{{
      loading: "Checking service status…",
      available: "Waiting for service status…",
      restricted: "Server and agent status is available to IT administrators.",
      unavailable: "Service status is temporarily unavailable.",
    }[availability]}</p>;
  }

  const processing = status.agents.filter(agent => agent.state === "processing").length;
  const ready = status.agents.filter(agent => agent.state === "ready").length;
  return (
    <>
      <dl className={styles.serviceStatus}>
        <div><dt>JARVIS API</dt><dd><StatusLabel state={status.jarvis} /></dd></div>
        <div><dt>OpenJarvis</dt><dd><StatusLabel state={status.openJarvis} /></dd></div>
        <div><dt>Ollama model</dt><dd><StatusLabel state={status.model}
          label={status.model === "unknown" ? "Unavailable" : undefined} /></dd></div>
      </dl>
      {status.agents.length > 0 && (
        <p className={styles.serviceStatusHint}>{ready} ready · {processing} processing</p>
      )}
    </>
  );
}

const agentDetails: Record<string, { icon: string; description: string }> = {
  GENERAL: { icon: "✳", description: "Helps with general requests and identifies the right area." },
  KNOWLEDGE: { icon: "▤", description: "Helps answer questions about documented knowledge." },
  MAINTENANCE: { icon: "⚙︎", description: "Helps with maintenance workflows and equipment issues." },
  IT: { icon: "▣", description: "Helps with IT support and operational workflows." },
  FINANCE: { icon: "$", description: "Helps with finance workflows and questions." },
  CODE: { icon: "‹/›", description: "Helps with application code, SQL and testing." },
  OPS: { icon: "⇄", description: "Guides factory workflows, including stock report adjustments." },
  SYSTEM: { icon: "⏻", description: "Helps diagnose service, configuration and deployment issues." },
};

type StatusCardItem = { name: string; state: Status; icon: string; description: string; label?: string };

export function HubStatusCard({ compact = false }: { compact?: boolean }) {
  const { status } = useContext(HubStatusContext);
  const card = useRef<HTMLElement>(null);
  const [active, setActive] = useState<{ name: string; anchor: number } | null>(null);
  if (!status) return null;

  const items: StatusCardItem[] = [
    { name: "JARVIS API", state: status?.jarvis ?? "unknown", icon: "▰", description: "Runs the Hub backend for sign-in and application requests." },
    { name: "OpenJarvis", state: status?.openJarvis ?? "unknown", icon: "⌘", description: "Receives chat requests and runs the selected agent." },
    { name: "Ollama model", state: status?.model ?? "unknown", icon: "◈", description: "Runs the local AI model that generates agent replies.",
      label: status?.model === "unknown" ? "Unavailable" : undefined },
    ...(status?.agents ?? []).map(agent => ({
      name: agent.id,
      state: agent.state,
      ...(agentDetails[agent.id] ?? { icon: "·", description: "Registered OpenJarvis agent." }),
    })),
  ];
  const selected = items.find(item => item.name === active?.name);

  function showDetails(name: string, button: HTMLButtonElement) {
    const bounds = button.getBoundingClientRect();
    setActive({ name, anchor: bounds.left + bounds.width / 2 - (card.current?.getBoundingClientRect().left ?? 0) });
  }

  return (
    <section className={`${styles.panel} ${styles.statusCard}${compact ? ` ${styles.compactStatusCard}` : ""}`}
      aria-label="JARVIS and agent status" ref={card}
      onMouseLeave={() => setActive(null)} onKeyDown={event => {
        if (event.key === "Escape") setActive(null);
      }}>
      <div className={styles.statusCardScroll} onScroll={() => setActive(null)}>
        <ul className={styles.statusCardList} role="list">
          {items.map(({ name, state, icon, description, label = statusText[state] }) => (
            <li key={name}>
              <button type="button" className={styles.statusCardIcon} data-state={state}
                aria-label={`${name}, ${label}. ${description}`}
                onMouseEnter={event => showDetails(name, event.currentTarget)}
                onFocus={event => showDetails(name, event.currentTarget)}
                onClick={event => showDetails(name, event.currentTarget)}
                onBlur={() => setActive(null)}>
                <span aria-hidden="true">{icon}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {selected && active && (
        <div className={styles.statusCardTooltip} aria-hidden="true"
          style={{ "--status-anchor": `${active.anchor}px` } as CSSProperties}>
          <div><strong>{selected.name}</strong><StatusLabel state={selected.state} label={selected.label} /></div>
          <p>{selected.description}</p>
        </div>
      )}
    </section>
  );
}

