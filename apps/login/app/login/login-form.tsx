"use client";
import { useState, type FormEvent } from "react";
import type { Session } from "@factory_ai/types";
import { loginDestination } from "../divisions";
import { factoryGroups } from "../factory-groups";
import styles from "./login-form.module.css";

type SignedInSession = Pick<Session, "displayName" | "groupId" | "userId" | "divisionCode" | "roles">;

const capabilities = [
  {
    icon: "division",
    title: "Open your division",
    description: "Use your factory account to reach your assigned division workspace.",
  },
  {
    icon: "workflow",
    title: "Manage workflows",
    description: "View published workflows, prepare drafts, and submit changes for approval based on your role.",
  },
  {
    icon: "support",
    title: "Use IT tools",
    description: "Look up Zammad support tickets and read the linked factory inbox when enabled for your account.",
  },
] as const;

export default function LoginForm({ test = false }: { test?: boolean }) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [session, setSession] = useState<SignedInSession | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const element = event.currentTarget;
    const form = new FormData(element);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: String(form.get("groupId") ?? "").trim(),
          userId: String(form.get("userId") ?? "").trim(),
          password: form.get("password"),
        }),
      });
      if (!response.ok) {
        setError(response.status === 503
          ? "Sign-in is unavailable. Please try again shortly."
          : "Check your Group ID, User ID, and password.");
        return;
      }
      element.reset();
      if (!test) {
        const { divisionHome } = await response.json();
        const next = new URLSearchParams(location.search).get("next");
        const destination = loginDestination(next, location.href) ?? loginDestination(divisionHome, location.href);
        if (destination) {
          location.assign(destination);
          return;
        }
      }
      const result = await fetch("/api/session", { cache: "no-store" });
      if (!result.ok) {
        setError("Sign-in was accepted, but the browser session could not be verified.");
        return;
      }
      setSession(await result.json());
    } catch {
      setError("Sign-in is unavailable. Please try again shortly.");
    } finally {
      setSubmitting(false);
    }
  }

  async function signOut() {
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/logout", { method: "POST" });
      if (!response.ok) throw new Error("Sign-out failed");
      setSession(null);
    } catch {
      setError("Sign-out is unavailable. Please try again shortly.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <a className={styles.wordmark} href="/login" aria-label="Kiswire Factory AI Hub sign-in">
          <span className={styles.brandMark} aria-hidden="true"><i /><i /><i /></span>
          <span>Kiswire <strong>Factory AI Hub</strong></span>
        </a>
        <a className={styles.sectionLink} href="#capabilities">
          What you can do <span aria-hidden="true">↓</span>
        </a>
      </header>

      <main className={styles.main}>
        <div className={styles.hero}>
          <section className={styles.signIn} aria-labelledby="sign-in-heading">
            <div className={styles.formContent}>
              <h1 id="sign-in-heading">
                {session ? "You’re signed in" : test ? "Test Factory AI Hub sign-in" : "Sign in to Factory AI Hub"}
              </h1>
              {!session && (
                <p className={styles.intro}>
                  {test ? "Use your factory account to verify your session." : "Use your factory account to access your workspace."}
                </p>
              )}
              {session ? (
                <div aria-busy={submitting}>
                  <p className={test ? styles.success : styles.intro} role="status">
                    {test ? "Sign-in verified"
                      : session.divisionCode
                        ? "Your division has no configured workspace. Contact IT for access."
                        : "Your account has no assigned division. Contact IT to request workspace access."}
                  </p>
                  <dl className={styles.details}>
                    <dt>Name</dt><dd>{session.displayName}</dd>
                    <dt>Group ID</dt><dd>{session.groupId ?? "Unassigned"}</dd>
                    <dt>User ID</dt><dd>{session.userId ?? "Unassigned"}</dd>
                    <dt>Division</dt><dd>{session.divisionCode ?? "Unassigned"}</dd>
                    <dt>Roles</dt><dd>{session.roles.join(", ") || "None assigned"}</dd>
                  </dl>
                  <button className={styles.action} type="button" disabled={submitting} onClick={signOut}>
                    {submitting ? "Signing out…" : "Sign out"}
                  </button>
                </div>
              ) : (
                <form className={styles.form} method="post" onSubmit={submit} aria-busy={submitting}>
                  <div className={styles.identifiers}>
                    <label>
                      Group ID
                      <select name="groupId" defaultValue="" required>
                        <option value="" disabled>Select factory</option>
                        {factoryGroups.map(({ id, name }) => (
                          <option key={id} value={id}>{name}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      User ID
                      <input name="userId" autoComplete="username" maxLength={20} spellCheck={false} required />
                    </label>
                  </div>
                  <label>
                    Password
                    <input name="password" type="password" autoComplete="current-password" maxLength={20} required />
                  </label>
                  <button className={styles.action} type="submit" disabled={submitting}>
                    {submitting ? "Signing in…" : "Sign in"}
                    <span aria-hidden="true">→</span>
                  </button>
                </form>
              )}
              {error && <p role="alert" className={styles.error}>{error}</p>}
            </div>
          </section>

          <div className={styles.visual}>
            <div className={styles.visualCopy}>
              <p>Factory AI Hub</p>
              <p>One workspace for<br className={styles.desktopBreak} /> factory operations.</p>
            </div>
          </div>
        </div>

        <section className={styles.capabilities} id="capabilities" aria-labelledby="capabilities-heading">
          <h2 id="capabilities-heading">What you can do</h2>
          <div className={styles.capabilityGrid}>
            {capabilities.map(({ icon, title, description }) => (
              <article className={styles.capability} key={icon}>
                <span className={styles.icon} data-icon={icon} aria-hidden="true"><i /></span>
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
