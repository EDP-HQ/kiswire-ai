"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { HubComposer } from "./HubComposer";
import { HUB_NAME, HubNavigation } from "./HubNavigation";
import styles from "./theme.module.css";

type HubModule = { href: string; label: string };
const defaultModules: HubModule[] = [{ href: "/workflows", label: "Workflows" }];
const HubModules = createContext(defaultModules);

export function HubModuleProvider({ modules, children }: { modules: HubModule[]; children: ReactNode }) {
  return <HubModules.Provider value={modules}>{children}</HubModules.Provider>;
}

export function HubWorkspace({ title, controls, chatFirst, children }: {
  title?: string;
  controls: ReactNode;
  chatFirst: boolean;
  children: ReactNode;
}) {
  const modules = useContext(HubModules);
  const [view, setView] = useState(chatFirst ? "chat" : "workspace");
  const [path, setPath] = useState("");
  const [chatKey, setChatKey] = useState(0);
  const [sidebar, setSidebar] = useState<"open" | "closed">();
  const [mobile, setMobile] = useState<boolean>();
  const menu = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setPath(window.location.pathname);
    if (window.location.hash === "#workspace") setView("workspace");
    const viewport = window.matchMedia("(max-width: 48rem)");
    const sync = () => setMobile(viewport.matches);
    sync();
    viewport.addEventListener("change", sync);
    return () => viewport.removeEventListener("change", sync);
  }, []);

  const sidebarOpen = sidebar ? sidebar === "open" : !mobile;

  function closeMobileMenu() {
    if (mobile) {
      setSidebar("closed");
      menu.current?.focus();
    }
  }

  function showView(next: "chat" | "workspace") {
    setView(next);
    closeMobileMenu();
  }

  function newChat() {
    setChatKey(key => key + 1);
    showView("chat");
  }

  return (
    <div className={`${styles.shell} ${styles.workspaceShell}`} data-sidebar={sidebar}
      onKeyDown={event => {
        if (event.key === "Escape" && sidebarOpen && !event.defaultPrevented) closeMobileMenu();
      }}>
      <header className={`${styles.header} ${styles.workspaceHeader}`}>
        <div className={styles.workspaceIdentity}>
          <button type="button" className={styles.sidebarTrigger} aria-label="Toggle navigation"
            aria-controls="hub-sidebar" aria-expanded={sidebar || mobile !== undefined ? sidebarOpen : undefined}
            onClick={() => setSidebar(sidebarOpen ? "closed" : "open")} ref={menu}>
            <span aria-hidden="true" />
          </button>
          <span>{title ?? HUB_NAME}</span>
        </div>
        {controls}
      </header>
      <aside id="hub-sidebar" className={styles.sidebar}>
        <HubNavigation signedIn />
        <button type="button" className={styles.newChat} onClick={newChat}>
          <span aria-hidden="true">+</span> New chat
        </button>
        <nav aria-label="Hub navigation" className={styles.sidebarLinks}>
          <button type="button" onClick={() => showView("chat")} aria-pressed={view === "chat"}>Conversation</button>
          <button type="button" onClick={() => showView("workspace")} aria-pressed={view === "workspace"}>Workspace</button>
        </nav>
        <nav aria-label="Workspace modules" className={styles.sidebarLinks}>
          <p>Modules</p>
          {path && path !== "/" && <a href="/#workspace">Dashboard</a>}
          {modules.map(({ href, label }) => (
            <a key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</a>
          ))}
        </nav>
      </aside>
      <main className={styles.workspaceMain}>
        <div className={styles.chatView} hidden={view !== "chat"}>
          <HubComposer key={chatKey} />
        </div>
        <div className={styles.main} id="workspace" hidden={view !== "workspace"}>{children}</div>
      </main>
    </div>
  );
}
