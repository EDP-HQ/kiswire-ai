"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, FormField, Panel } from "@factory_ai/ui";
import styles from "./users.module.css";

type Scope = { factoryId: number | null; divisionId: number | null };
type ScopeOption = { id: number; name: string; code: string; active: boolean };
type Role = { id: number; role: string } & Scope;
type User = {
  id: number; display_name: string; group_id: string | null; user_id: string | null;
  home_factory_id: number | null; home_division_id: number | null; is_active: boolean; roles: Role[];
};
type Options = {
  currentUserId: number;
  factories: ScopeOption[]; divisions: ScopeOption[];
  pairs: { factoryId: number; divisionId: number }[];
  roles: { code: string; description: string | null }[];
};
const emptyScope: Scope = { factoryId: null, divisionId: null };

async function usersRequest<T>(path = "", method = "GET", payload?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/users" + path, {
    method, signal,
    headers: method === "GET" ? undefined : { "Content-Type": "application/json", "X-JARVIS-Users": "1" },
    body: payload && JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 403) throw new Error("Global IT administrator access is required.");
    if (response.status === 401) throw new Error("Sign in again to manage users.");
    throw new Error(Array.isArray(result?.message) ? result.message.join(" ") : result?.message ?? "Users & Roles is unavailable.");
  }
  return result;
}

function ScopeFields({ scope, options, onChange, home = false }: {
  scope: Scope; options: Options; onChange: (scope: Scope) => void; home?: boolean;
}) {
  const { factoryId, divisionId } = scope;
  const allowed = (factory: number | null, division: number | null) =>
    home || factory === null || division === null ||
    options.pairs.some(pair => pair.factoryId === factory && pair.divisionId === division);
  return (
    <>
      <FormField label={home ? "Home factory" : "Factory scope"}>
        <select value={factoryId ?? ""} onChange={event => {
          const next = event.target.value ? Number(event.target.value) : null;
          onChange({ factoryId: next, divisionId: allowed(next, divisionId) ? divisionId : null });
        }}>
          <option value="">{home ? "Unassigned" : "All factories"}</option>
          {options.factories.filter(item => item.active || item.id === factoryId).map(item =>
            <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}
        </select>
      </FormField>
      <FormField label={home ? "Home division" : "Division scope"}>
        <select value={divisionId ?? ""} onChange={event => onChange({
          factoryId, divisionId: event.target.value ? Number(event.target.value) : null,
        })}>
          <option value="">{home ? "Unassigned" : "All divisions"}</option>
          {options.divisions.filter(item => item.id === divisionId || (item.active && allowed(factoryId, item.id))).map(item =>
            <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}
        </select>
      </FormField>
    </>
  );
}

function FactoryUserForm({ onAdd, busy }: {
  onAdd: (groupId: string, userId: string) => void; busy: boolean;
}) {
  const [groupId, setGroupId] = useState("");
  const [userId, setUserId] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy) onAdd(groupId.trim(), userId.trim());
  }
  return (
    <Panel aria-labelledby="add-factory-user">
      <h2 id="add-factory-user">Add factory user</h2>
      <p className={styles.hint}>Enter an active factory account’s Group ID and User ID. Users continue to sign in with their factory password.</p>
      <form onSubmit={submit}>
        <fieldset className={styles.fields} disabled={busy}>
          <FormField label="Group ID">
            <input value={groupId} onChange={event => setGroupId(event.target.value)} inputMode="numeric"
              required pattern="[0-9]{2}" maxLength={2} autoComplete="off" />
          </FormField>
          <FormField label="Factory User ID">
            <input value={userId} onChange={event => setUserId(event.target.value)} required maxLength={20} autoComplete="off" />
          </FormField>
          <Button type="submit" disabled={!/^\d{2}$/.test(groupId) || !userId.trim()}>Add user</Button>
        </fieldset>
      </form>
    </Panel>
  );
}

function UserDetails({ user, options, busy, update }: {
  user: User; options: Options; busy: boolean;
  update: (path: string, method: string, payload: object | undefined, message: string) => void;
}) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [isActive, setActive] = useState(user.is_active);
  const [home, setHome] = useState<Scope>({ factoryId: user.home_factory_id, divisionId: user.home_division_id });
  const [roleCode, setRoleCode] = useState("");
  const [scope, setScope] = useState<Scope>(emptyScope);
  const globalGrant = roleCode === "it_admin" && scope.factoryId === null && scope.divisionId === null;
  const scopeText = (role: Role) => [
    options.factories.find(item => item.id === role.factoryId)?.code ?? (role.factoryId === null ? "All factories" : `Factory #${role.factoryId}`),
    options.divisions.find(item => item.id === role.divisionId)?.code ?? (role.divisionId === null ? "All divisions" : `Division #${role.divisionId}`),
  ].join(" · ");
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (user.is_active && !isActive &&
        !window.confirm(`Deactivate Hub access for ${user.display_name}?`)) return;
    update(`/${user.id}/home`, "PUT", { ...home, displayName: displayName.trim(), isActive }, "User profile saved.");
  }
  function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (globalGrant && !window.confirm(`Grant global IT administrator access to ${user.display_name}?`)) return;
    update(`/${user.id}/roles`, "POST", { ...scope, roleCode }, "Role grant saved.");
  }
  return (
    <div className={styles.details}>
      <Panel aria-labelledby="edit-user">
        <h2 id="edit-user">{user.display_name}{user.id === options.currentUserId ? " (you)" : ""}</h2>
        <form onSubmit={save}>
          <fieldset className={styles.fields} disabled={busy}>
            <FormField label="Display name">
              <input value={displayName} onChange={event => setDisplayName(event.target.value)} maxLength={200} required />
            </FormField>
            <ScopeFields scope={home} options={options} onChange={setHome} home />
            <label className={styles.check}>
              <input type="checkbox" checked={isActive} onChange={event => setActive(event.target.checked)} />
              Active Hub account
            </label>
            <Button type="submit" disabled={!displayName.trim()}>Save profile</Button>
          </fieldset>
        </form>
      </Panel>
      <Panel aria-labelledby="role-grants">
        <h2 id="role-grants">Role grants</h2>
        {user.roles.length === 0 && <p className={styles.hint}>No roles assigned.</p>}
        <ul className={styles.grants}>
          {user.roles.map(role => (
            <li key={role.id}>
              <div><strong>{role.role}</strong><div className={styles.hint}>{scopeText(role)}</div></div>
              <Button type="button" variant="secondary" disabled={busy} aria-label={`Remove ${role.role} · ${scopeText(role)}`}
                onClick={() => {
                  if (window.confirm(`Remove ${role.role} (${scopeText(role)}) from ${user.display_name}?`)) {
                    update(`/${user.id}/roles/${role.id}`, "DELETE", undefined, "Role removed.");
                  }
                }}>Remove</Button>
            </li>
          ))}
        </ul>
        <form onSubmit={grant}>
          <fieldset className={styles.fields} disabled={busy}>
            <FormField label="Role">
              <select required value={roleCode} onChange={event => setRoleCode(event.target.value)}>
                <option value="">Select a role</option>
                {options.roles.map(role => <option key={role.code} value={role.code}>{role.code}</option>)}
              </select>
            </FormField>
            <ScopeFields scope={scope} options={options} onChange={setScope} />
            {globalGrant && <p className={styles.hint}>This role grants IT administrator access across all factories and divisions.</p>}
            <Button type="submit" disabled={!roleCode}>Grant role</Button>
          </fieldset>
        </form>
      </Panel>
    </div>
  );
}

export function UserDirectory() {
  const [options, setOptions] = useState<Options>();
  const [users, setUsers] = useState<User[]>([]);
  const [selected, setSelected] = useState<number>();
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([usersRequest<User[]>("", "GET", undefined, controller.signal),
      usersRequest<Options>("/options", "GET", undefined, controller.signal)])
      .then(([rows, settings]) => { setUsers(rows); setOptions(settings); setSelected(rows[0]?.id); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, []);

  async function perform(operation: () => Promise<{ message: string; userId?: number }>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const result = await operation();
      setStatus(result.message);
      setUsers(await usersRequest<User[]>());
      if (result.userId !== undefined) { setSelected(result.userId); setFilter(""); setAdding(false); }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }

  const current = users.find(user => user.id === selected);
  const search = filter.trim().toLowerCase();
  const filtered = users.filter(user => [user.display_name, user.group_id, user.user_id]
    .some(value => value?.toLowerCase().includes(search)));
  return (
    <div className={styles.page}>
      {options && (
        <div className={styles.toolbar}>
          <p className={styles.hint}>{users.length} {users.length === 1 ? "account" : "accounts"}</p>
          <Button type="button" variant={adding ? "secondary" : "primary"} onClick={() => setAdding(!adding)} disabled={busy}
            aria-expanded={adding}>{adding ? "Close add form" : "Add factory user"}</Button>
        </div>
      )}
      {adding && options && <FactoryUserForm busy={busy} onAdd={(groupId, userId) => perform(async () => {
        const result = await usersRequest<{ id: number; created: boolean }>("", "POST", { groupId, userId });
        return { userId: result.id, message: result.created ? "Factory user added." : "This factory user is already linked." };
      })} />}
      {status && <p role="status" className={styles.success}>{status}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {!options && !error && <p role="status">Loading Hub users…</p>}
      {options && (
        <div className={styles.columns}>
          <Panel aria-labelledby="user-directory" className={styles.directory}>
            <h2 id="user-directory">User directory</h2>
            <FormField label="Find a user">
              <input type="search" value={filter} onChange={event => setFilter(event.target.value)} />
            </FormField>
            {filtered.length === 0 && <p className={styles.hint}>No matching users.</p>}
            <ul className={styles.userList}>
              {filtered.map(user => (
                <li key={user.id}>
                  <button type="button" aria-pressed={user.id === selected} onClick={() => setSelected(user.id)} disabled={busy}>
                    <strong>{user.display_name}</strong>
                    <span>{user.group_id && user.user_id ? `${user.group_id} · ${user.user_id}` : `Hub #${user.id}`}</span>
                    {!user.is_active && <span>Inactive</span>}
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
          {current && <UserDetails key={current.id} user={current} options={options} busy={busy}
            update={(path, method, payload, message) => perform(async () => {
              await usersRequest(path, method, payload);
              return { message };
            })} />}
        </div>
      )}
    </div>
  );
}
