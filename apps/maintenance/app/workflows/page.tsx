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
        <h2>Breakdown workflow</h2>
        <ol>{breakdownWorkflow.steps.map(step => <li key={step.id}>{step.label}</li>)}</ol>
        <p>The Maintenance agent prepares the first draft. A maintenance supervisor reviews each report before action is taken.</p>
      </section>
      <BreakdownPreview />
    </div>
  </AppShell>;
}
