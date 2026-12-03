import { AppShell } from "@factory_ai/ui";
import { BreakdownPreview } from "./BreakdownPreview";
import { breakdownWorkflow } from "./breakdown-workflow";
import styles from "./workflows.module.css";

export default function Workflows() {
  return <AppShell title="Maintenance Workflows">
    <div className={styles.stack}>
      <header>
        <h1>Machine Breakdown Report</h1>
        <p>KSB Maintenance · Draft example · Not published</p>
      </header>
      <section className={styles.panel}>
        <h2>Proposed workflow</h2>
        <ol>{breakdownWorkflow.steps.map(step => <li key={step.id}>{step.label}</li>)}</ol>
        <p>IT approves the workflow version before it can be used. The supervisor review is a separate step for each submitted report.</p>
      </section>
      <BreakdownPreview />
    </div>
  </AppShell>;
}
