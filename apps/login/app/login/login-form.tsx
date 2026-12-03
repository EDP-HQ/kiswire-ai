"use client";
import { useState, type FormEvent } from "react";
import { AppShell, Button, FormField, HUB_NAME, Panel } from "@factory_ai/ui";
import type { Session } from "@factory_ai/types";
import { loginDestination } from "../divisions";
import type { FactoryGroup } from "../factory-groups";
import { ServiceStatus } from "./ServiceStatus";
import styles from "./login-form.module.css";

type SignedInSession = Pick<Session, "displayName" | "groupId" | "userId" | "divisionCode" | "roles">;

const capabilities = [
  {
    title: "Open your division",
    description: "Use your factory account to reach your assigned division workspace.",
  },
  {
    title: "Manage workflows",
    description: "View published workflows, prepare drafts, and submit changes for approval based on your role.",
  },
  {
    title: "Use IT support tickets",
    description: "Read the linked factory inbox when enabled for your account.",
  },
] as const;

export default function LoginForm({ test = false, factoryGroups }: {
  test?: boolean;
  factoryGroups: FactoryGroup[] | null;
}) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [session, setSession] = useState<SignedInSession | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factoryGroups?.length) return;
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
    <AppShell signedIn={false} showStatusCard={Boolean(session)} headerActions={<a href="#capabilities">What you can do</a>}>
      <div className={styles.columns}>
        <section className={styles.formContent} aria-labelledby="sign-in-heading">
        <h1 id="sign-in-heading">
          {session ? "You’re signed in" : test ? `Test ${HUB_NAME} sign-in` : `Sign in to ${HUB_NAME}`}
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
            <Button type="button" disabled={submitting} onClick={signOut}>
              {submitting ? "Signing out…" : "Sign out"}
            </Button>
          </div>
        ) : (
          <form className={styles.form} method="post" onSubmit={submit} aria-busy={submitting}>
            <div className={styles.identifiers}>
              <FormField label="Group ID">
                <select name="groupId" defaultValue="" disabled={!factoryGroups?.length} required>
                  <option value="" disabled>Select factory</option>
                  {factoryGroups?.map(({ id, name }) => (
                    <option key={id} value={id}>{name} ({id})</option>
                  ))}
                </select>
              </FormField>
              <FormField label="User ID">
                <input name="userId" autoComplete="username" maxLength={20} spellCheck={false} required />
              </FormField>
            </div>
            <FormField label="Password">
              <input name="password" type="password" autoComplete="current-password" maxLength={20} required />
            </FormField>
            {!factoryGroups?.length && (
              <p role="alert" className={styles.error}>
                {factoryGroups ? "No factories are configured for sign-in. Contact IT."
                  : "The factory list is unavailable. Refresh this page to try again."}
              </p>
            )}
            <ServiceStatus>
              <Button type="submit" disabled={submitting || !factoryGroups?.length}>
                {submitting ? "Signing in…" : "Sign in"}
              </Button>
            </ServiceStatus>
          </form>
        )}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        </section>

        <Panel id="capabilities" aria-labelledby="capabilities-heading">
          <h2 id="capabilities-heading">What you can do</h2>
          <div className={styles.capabilityGrid}>
            {capabilities.map(({ title, description }) => (
              <article className={styles.capability} key={title}>
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}
