import { AppShell } from "@factory_ai/ui";
import workflow from "@factory_ai/shared/registry/example.incoming-inspection.workflow.json";
import registry from "@factory_ai/shared/registry/tools.registry.json";

export default function Workflows() {
  return (
    <AppShell title="Quality Workflows">
      <main style={{ maxWidth: 960, margin: "0 auto", padding: "24px 16px" }}>
        <p style={{ color: "#64748b", margin: 0 }}>{workflow.department} · v{workflow.version}</p>
        <h1 style={{ margin: "8px 0" }}>{workflow.name}</h1>
        <p style={{ color: "#475569", marginTop: 0 }}>{workflow.purpose}</p>

        <section aria-labelledby="incoming-qc-flow">
          <h2 id="incoming-qc-flow">Workflow</h2>
          <ol style={{ display: "grid", gap: 12, paddingLeft: 24 }}>
            {workflow.steps.map((step) => (
              <li key={step.id}>
                <strong>{step.id.replaceAll("_", " ")}</strong>
                <span style={{ color: "#64748b" }}> · {step.type}</span>
                {step.type === "agent" && <span> · {workflow.agents.find((agent) => agent.id === step.agent)?.role}</span>}
                {step.type === "approval" && <span> · {step.approver}: {step.action}</span>}
                {step.type === "tool" && <span> · {step.tool}</span>}
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="incoming-qc-governance">
          <h2 id="incoming-qc-governance">Approval and audit</h2>
          <p>QC Inspector performs sampling. QC Manager approves disposition. Agents can draft but cannot release or reject material.</p>
          <p>Workflow audit logging is {workflow.governance.auditLog ? "enabled" : "disabled"}. Approval gates escalate after {workflow.governance.escalation.gateTimeoutHours} hours.</p>
        </section>

        <section aria-labelledby="incoming-qc-tools">
          <h2 id="incoming-qc-tools">Shared tools</h2>
          <ul>
            {registry.tools.map((tool) => <li key={tool.id}><code>{tool.id}</code> — {tool.access}</li>)}
          </ul>
          <p style={{ color: "#64748b" }}>Tool access is scoped to the signed-in factory and division.</p>
        </section>
      </main>
    </AppShell>
  );
}
