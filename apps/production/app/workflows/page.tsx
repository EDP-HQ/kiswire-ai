import { AppShell } from "@factory_ai/ui";
import Link from "next/link";
import styles from "./workflows.module.css";

export default function Workflows() {
  return (
    <AppShell title="Production Workflows">
      <div className={styles.page}>
        <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
          <Link href="/">Production</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Workflows</span>
        </nav>
        <h1>Production Workflows</h1>
        <section className={styles.panel} aria-labelledby="production-agent">
          <h2 id="production-agent">Production Agent</h2>
          <Link className={styles.workflowLink} href="/workflows/adjustment">
            <strong>Adjustment</strong>
            <span>Enter and review a BW Stock Report Adjustment Request.</span>
          </Link>
        </section>
      </div>
    </AppShell>
  );
}
