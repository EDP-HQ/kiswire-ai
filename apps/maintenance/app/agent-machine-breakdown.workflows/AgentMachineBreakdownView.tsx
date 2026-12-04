"use client";

import { useEffect, useState } from "react";
import { BreakdownPreview } from "../workflows/BreakdownPreview";
import form from "../workflows/agent-machine-breakdown.workflows/machine-breakdown.form.json";
import localWorkflow from "../workflows/agent-machine-breakdown.workflows/agent-machine-breakdown.workflows.json";

type WorkflowPayload = { code: string; current_version: number | null; definition: typeof localWorkflow | null };

export function AgentMachineBreakdownView({ workflowId }: { workflowId?: string }) {
  const [workflow, setWorkflow] = useState<typeof localWorkflow | null>(null);
  const [message, setMessage] = useState(workflowId ? "Loading approved workflow…" : "Request approval for this workflow from the Maintenance Workflows page before using it.");

  useEffect(() => {
    if (!workflowId) return;
    if (!/^\d+$/.test(workflowId)) {
      setMessage("Invalid workflow selection. Choose an approved workflow from Maintenance Workflows.");
      return;
    }
    let active = true;
    fetch(`/api/workflows/${workflowId}`, { cache: "no-store" })
      .then(async response => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message ?? "Could not load this workflow.");
        return result as WorkflowPayload;
      })
      .then(result => {
        if (!active) return;
        if (result.code !== "KSB_MAINT_BREAKDOWN" || result.current_version === null || !result.definition) {
          setWorkflow(null);
          setMessage("This workflow is not published for use yet.");
          return;
        }
        setWorkflow(result.definition);
        setMessage("");
      })
      .catch(failure => {
        if (active) {
          setWorkflow(null);
          setMessage(failure instanceof Error ? failure.message : "Could not load this workflow.");
        }
      });
    return () => { active = false; };
  }, [workflowId]);

  return <main style={{ maxWidth: 960, margin: "0 auto", padding: "24px 16px", display: "grid", gap: 18 }}>
    <header>
      <p style={{ color: "#64748b", margin: 0 }}>{workflow?.department ?? localWorkflow.department} · v{workflow?.version ?? localWorkflow.version}</p>
      <h1 style={{ margin: "8px 0" }}>{workflow?.name ?? localWorkflow.name}</h1>
      <p>{workflow?.purpose ?? localWorkflow.purpose}</p>
    </header>
    {message && <section role="status" style={{ padding: 16, background: "#fff7ed", borderRadius: 10 }}>{message} <a href="/workflows">Go to Workflows</a></section>}
    {workflow && <>
      <section style={{ padding: 16, background: "white", border: "1px solid #dbe3ea", borderRadius: 10 }}>
        <h2>Report form</h2>
        <p>{form.description}</p>
        <ul>{form.fields.map(field => <li key={field.id}>{field.label}{field.required ? " (required)" : " (optional)"}</li>)}</ul>
      </section>
      <section style={{ padding: 16, background: "white", border: "1px solid #dbe3ea", borderRadius: 10 }}>
        <h2>Workflow stages</h2>
        {workflow.checklist.map(stage => <section key={stage.id}>
          <h3>{stage.title}</h3>
          <ul>{stage.items.map(item => <li key={item}>{item}</li>)}</ul>
        </section>)}
      </section>
      <BreakdownPreview />
      <p style={{ color: "#64748b" }}>JARVIS prepares a draft only. A Maintenance Supervisor reviews and approves it before maintenance work proceeds.</p>
    </>}
  </main>;
}
