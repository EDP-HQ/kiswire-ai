import { AppShell } from "@factory_ai/ui";
import { BreakdownPreview } from "./BreakdownPreview";
import { breakdownProcessChecklist } from "./breakdown-workflow";
import styles from "./workflows.module.css";

export default function Workflows() {
  return <AppShell title="Maintenance Workflows">
    <div className={styles.stack}>
      <header>
        <h1>Machine Breakdown Report</h1>
        <p>KSB Maintenance · Draft example · Not published</p>
      </header>
      <section className={styles.panel}>
        <h2>Breakdown process checklist</h2>
        <div className={styles.checklist}>
          {breakdownProcessChecklist.map(stage => <section key={stage.stepId}>
            <h3>{stage.title}</h3>
            <ul>{stage.items.map(item => <li key={item}><span aria-hidden="true">□</span> {item}</li>)}</ul>
          </section>)}
        </div>
        <p>Follow these stages in order. The agent returns a draft; the supervisor review and approval happen outside this form.</p>
      </section>
      <BreakdownPreview />
    </div>
  </AppShell>;
}
