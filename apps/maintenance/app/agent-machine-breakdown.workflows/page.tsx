import { AppShell } from "@factory_ai/ui";
import { AgentMachineBreakdownView } from "./AgentMachineBreakdownView";

export default function MachineBreakdownWorkflow({ searchParams }: { searchParams?: { workflowId?: string } }) {
  return <AppShell title="Machine Breakdown">
    <AgentMachineBreakdownView workflowId={searchParams?.workflowId} />
  </AppShell>;
}
