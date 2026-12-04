"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import template from "@factory_ai/shared/registry/workflow.template.json";
import breakdownWorkflow from "./agent-machine-breakdown.workflows/agent-machine-breakdown.workflows.json";

type Version = { version_no: number; status: string; published_at?: string | null };
type Workflow = {
  id: number;
  code: string;
  name: string;
  description: string | null;
  current_version: number | null;
  versions: Version[];
  definition?: unknown;
};

const buttonStyle = { border: 0, borderRadius: 8, padding: "9px 13px", background: "#123b5d", color: "white", cursor: "pointer" } as const;
const fieldStyle = { display: "grid", gap: 6, marginBottom: 12 } as const;
const inputStyle = { width: "100%", boxSizing: "border-box" as const, padding: 10, border: "1px solid #cbd5e1", borderRadius: 8, font: "inherit" };

async function jsonRequest(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    headers: { ...(init?.headers ?? {}), ...(init?.method && init.method !== "GET" ? { "X-JARVIS-Workflow": "1", "Content-Type": "application/json" } : {}) },
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message ?? `Request failed (${response.status})`);
  return result;
}

export function WorkflowManager() {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [pending, setPending] = useState(false);
  const [canPublish, setCanPublish] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const items = await jsonRequest("/api/workflows") as Omit<Workflow, "versions">[];
    const rows = await Promise.all(items.map(async item => {
      try {
        const versions = await jsonRequest(`/api/workflows/${item.id}/versions`) as Version[];
        return { ...item, versions };
      } catch {
        return { ...item, versions: [] };
      }
    }));
    setWorkflows(rows);
  }, []);

  useEffect(() => {
    load().catch(failure => setError(failure instanceof Error ? failure.message : "Unable to load workflows."));
    jsonRequest("/api/workflows/context").then((context: { roles: string[] }) => {
      setCanPublish(context.roles.includes("it_admin") || context.roles.includes("division_approver"));
    }).catch(() => setCanPublish(false));
  }, [load]);

  async function submitDefinition(code: string, workflowName: string, description: string, definition: unknown): Promise<boolean> {
    setPending(true);
    setError("");
    setNotice("");
    try {
      const created = await jsonRequest("/api/workflows/request", {
        method: "POST",
        body: JSON.stringify({ code, name: workflowName, description, definition }),
      });
      setNotice(`Request submitted for approval (workflow ${created.id}, version ${created.version_no}).`);
      await load();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to request this workflow.");
      return false;
    } finally {
      setPending(false);
    }
  }

  async function submitNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const slug = name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
    const safeCode = `KSB_MAINT_${slug}`.slice(0, 50);
    if (!slug || !purpose.trim()) {
      setError("Enter a workflow name and describe what it should do.");
      return;
    }
    const definition = JSON.parse(JSON.stringify(template)) as {
      id: string; name: string; department: string; purpose: string; division: string; agent: string;
      trigger: { source: string; event: string };
      agents: Array<{ id: string; role: string; instructions: string[] }>;
      steps: Array<{ agent?: string; input?: Record<string, string> }>;
    };
    const agentId = "maintenance_requested_workflow_agent";
    definition.id = safeCode.toLowerCase();
    definition.name = name.trim();
    definition.department = "Maintenance";
    definition.purpose = purpose.trim();
    definition.division = "MAINTENANCE";
    definition.agent = agentId;
    definition.trigger.source = "maintenance_app";
    definition.trigger.event = `${definition.id}_started`;
    definition.agents[0].id = agentId;
    definition.agents[0].role = purpose.trim();
    definition.agents[0].instructions = [purpose.trim(), "Prepare a draft only. Identify missing information and wait for the required human approval before any action."];
    definition.steps[0].agent = agentId;
    definition.steps[0].input = { request: purpose.trim() };
    if (await submitDefinition(safeCode, name.trim(), purpose.trim(), definition)) {
      setName("");
      setPurpose("");
    }
  }

  async function requestBreakdown() {
    await submitDefinition("KSB_MAINT_BREAKDOWN", breakdownWorkflow.name, breakdownWorkflow.purpose, breakdownWorkflow);
  }

  async function inspectDefinition(workflow: Workflow, version: number) {
    setError("");
    try {
      const result = await jsonRequest(`/api/workflows/${workflow.id}/versions/${version}`);
      setWorkflows(rows => rows.map(row => row.id === workflow.id ? { ...row, definition: result.definition } : row));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "This version is not available to your account.");
    }
  }

  async function publish(workflow: Workflow, version: number) {
    setPending(true);
    setError("");
    try {
      await jsonRequest(`/api/workflows/${workflow.id}/versions/${version}/publish`, { method: "POST", body: "{}" });
      setNotice(`${workflow.name} is approved and available to this division.`);
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to publish this workflow.");
    } finally {
      setPending(false);
    }
  }

  async function submitForApproval(workflow: Workflow, version: number) {
    setPending(true);
    setError("");
    try {
      await jsonRequest(`/api/workflows/${workflow.id}/versions/${version}/submit`, { method: "POST", body: "{}" });
      setNotice(`${workflow.name} was submitted for approval.`);
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to submit this workflow.");
    } finally {
      setPending(false);
    }
  }

  return <div style={{ display: "grid", gap: 18 }}>
    <section style={{ background: "white", border: "1px solid #dbe3ea", borderRadius: 12, padding: 18 }}>
      <h2 style={{ marginTop: 0 }}>Request Machine Breakdown</h2>
      <p>Send the standard Maintenance breakdown workflow to a supervisor for approval.</p>
      <button type="button" style={buttonStyle} disabled={pending} onClick={requestBreakdown}>Request approval</button>
    </section>

    <section style={{ background: "white", border: "1px solid #dbe3ea", borderRadius: 12, padding: 18 }}>
      <h2 style={{ marginTop: 0 }}>Request another workflow</h2>
      <form onSubmit={submitNew}>
        <label style={fieldStyle}>Workflow name
          <input style={inputStyle} value={name} onChange={event => setName(event.target.value)} maxLength={200} required placeholder="Example: Weekly equipment checks" />
        </label>
        <label style={fieldStyle}>What should JARVIS do?
          <textarea style={inputStyle} value={purpose} onChange={event => setPurpose(event.target.value)} maxLength={1000} rows={3} required placeholder="Describe the task and what needs human approval." />
        </label>
        <button type="submit" style={buttonStyle} disabled={pending}>{pending ? "Sending request…" : "Create draft and request approval"}</button>
      </form>
      <p style={{ color: "#64748b", fontSize: 13 }}>New requests use the shared workflow template and standard tool registry. Division members can request; an authorized approver publishes it.</p>
    </section>

    {error && <p role="alert" style={{ color: "#991b1b" }}>{error}</p>}
    {notice && <p role="status" style={{ color: "#166534" }}>{notice}</p>}

    <section style={{ background: "white", border: "1px solid #dbe3ea", borderRadius: 12, padding: 18 }}>
      <h2 style={{ marginTop: 0 }}>Available and requested workflows</h2>
      {workflows.length === 0 ? <p>No workflows are registered for this scope yet.</p> : <div style={{ display: "grid", gap: 12 }}>
        {workflows.map(workflow => {
          const pendingVersion = workflow.versions.find(version => version.status === "pending_approval");
          const latestVersion = workflow.versions[0];
          const published = workflow.current_version !== null;
          return <article key={workflow.id} style={{ borderTop: "1px solid #e2e8f0", paddingTop: 12 }}>
            <h3 style={{ margin: "0 0 4px" }}>{workflow.name}</h3>
            <p style={{ margin: "0 0 8px", color: "#64748b" }}>{workflow.description ?? workflow.code}</p>
            <p style={{ margin: "0 0 10px" }}>{published ? `Available · published version ${workflow.current_version}` : latestVersion?.status ?? "Draft"}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {latestVersion && <button type="button" style={buttonStyle} onClick={() => inspectDefinition(workflow, latestVersion.version_no)}>Review definition</button>}
              {latestVersion?.status === "draft" && <button type="button" style={buttonStyle} disabled={pending} onClick={() => submitForApproval(workflow, latestVersion.version_no)}>Submit for approval</button>}
              {pendingVersion && canPublish && <button type="button" style={buttonStyle} disabled={pending} onClick={() => publish(workflow, pendingVersion.version_no)}>Approve & publish</button>}
              {published && workflow.code === "KSB_MAINT_BREAKDOWN" && <a href={`/agent-machine-breakdown.workflows?workflowId=${workflow.id}`} style={{ ...buttonStyle, textDecoration: "none" }}>Open draft assistant</a>}
            </div>
            {workflow.definition !== undefined && <pre style={{ overflow: "auto", maxHeight: 360, background: "#0f172a", color: "#e2e8f0", padding: 12, borderRadius: 8 }}>{JSON.stringify(workflow.definition, null, 2)}</pre>}
          </article>;
        })}
      </div>}
    </section>
  </div>;
}
