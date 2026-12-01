import { AppShell } from "@factory_ai/ui";
import Link from "next/link";
import styles from "../workflows.module.css";
import AdjustmentForm from "./AdjustmentForm";

export const metadata = { title: "BW Stock Report Adjustment Request | Kiswire Production" };

export default function AdjustmentPage() {
  return (
    <AppShell title="Production Workflows">
      <div className={styles.page}>
        <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
          <Link href="/">Production</Link>
          <span aria-hidden="true">/</span>
          <Link href="/workflows">Workflows</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Adjustment</span>
        </nav>
        <h1>BW Stock Report Adjustment Request</h1>
        <p className={styles.intro}>
          Enter the request details and review your adjustment. Fields marked * are required.
        </p>
        <AdjustmentForm />
      </div>
    </AppShell>
  );
}
