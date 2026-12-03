import type { WorkflowDefinition } from "@factory_ai/types";

export const breakdownForm = {
  id: "machine-breakdown",
  fields: [
    { name: "machineId", label: "Machine ID", type: "text", maxLength: 80 },
    { name: "observedAt", label: "Observed at (factory local time)", type: "datetime-local" },
    { name: "symptom", label: "What did you observe?", type: "textarea", maxLength: 1000 },
  ],
} as const;

export const breakdownWorkflow = {
  trigger: { type: "form", formId: breakdownForm.id },
  steps: [
    { id: "report", type: "input", label: "Technician enters the breakdown details" },
    { id: "summarize", type: "agent", agent: "MAINTENANCE", label: "Maintenance agent prepares a draft summary" },
    { id: "review", type: "approval", role: "maintenance_supervisor", label: "Maintenance supervisor reviews the report" },
  ],
  transitions: [
    { from: "report", to: "summarize" },
    { from: "summarize", to: "review" },
  ],
} satisfies WorkflowDefinition;

// Resolve these IDs from the authenticated editor's scope on the server.
export function makeBreakdownDraft(divisionId: number, factoryId: number) {
  return {
    code: "KSB_MAINT_BREAKDOWN",
    name: "KSB Maintenance: Machine Breakdown Report",
    divisionId,
    factoryId,
    definition: breakdownWorkflow,
  };
}

