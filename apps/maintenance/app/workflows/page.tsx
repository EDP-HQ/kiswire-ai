import { AppShell } from "@factory_ai/ui";
import { WorkflowManager } from "./WorkflowManager";
import styles from "./workflows.module.css";

export default function Workflows() {
  return <AppShell title="Maintenance Workflows">
    <div className={styles.stack}>
      <header>
        <h1>Maintenance Workflows</h1>
        <p>Request a workflow, review its approval status, and open approved workflows.</p>
      </header>
      <WorkflowManager />
    </div>
  </AppShell>;
}
