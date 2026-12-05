import { authApiUrl, COOKIE } from "@factory_ai/auth";
import { AppShell, HubServiceStatus, HubStatusCard, Panel } from "@factory_ai/ui";
import { cookies } from "next/headers";
import Link from "next/link";
import styles from "./dashboard.module.css";

type WorkflowRow = { division_code: string; current_version: number | null };

async function getWorkflows(): Promise<WorkflowRow[] | null> {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  try {
    const response = await fetch(authApiUrl("/workflows"), {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (!Array.isArray(data) || !data.every(row => typeof row?.division_code === "string" &&
        (row.current_version === null || Number.isInteger(row.current_version)))) return null;
    return data;
  } catch {
    return null;
  }
}

export default async function Home() {
  const workflows = await getWorkflows();
  const divisions = new Map<string, { total: number; published: number }>();
  let published = 0;

  for (const workflow of workflows ?? []) {
    const group = divisions.get(workflow.division_code) ?? { total: 0, published: 0 };
    group.total++;
    if (workflow.current_version !== null) {
      group.published++;
      published++;
    }
    divisions.set(workflow.division_code, group);
  }

  const rows = [...divisions].sort(([a], [b]) => a.localeCompare(b));
  const maximum = Math.max(1, ...rows.map(([, group]) => group.total));
  const total = workflows?.length ?? 0;

  return (
    <AppShell title="IT (All Divisions)" statusCardPlacement="inline" chatFirst>
      <div className={styles.heading}>
        <h1>IT Dashboard</h1>
        <HubStatusCard compact />
      </div>

      <div className={styles.widgets}>
        <Panel className={styles.chart} aria-labelledby="workflow-chart">
          <h2 id="workflow-chart">Graf workflow</h2>
          <p className={styles.widgetIntro}>Workflow aktif mengikut bahagian dan skop akses anda.</p>
          {rows.length > 0 ? (
            <>
              <ul className={styles.chartRows}>
                {rows.map(([division, group]) => (
                  <li key={division} aria-label={`${division}, ${group.published} diterbitkan daripada ${group.total}`}>
                    <strong>{division}</strong>
                    <span className={styles.track} aria-hidden="true">
                      <span className={styles.published} style={{ width: `${group.published / maximum * 100}%` }} />
                      <span className={styles.unpublished} style={{ width: `${(group.total - group.published) / maximum * 100}%` }} />
                    </span>
                    <span>{group.total}</span>
                  </li>
                ))}
              </ul>
              <div className={styles.legend}>
                <span><i className={styles.published} aria-hidden="true" /> Diterbitkan</span>
                <span><i className={styles.unpublished} aria-hidden="true" /> Belum diterbitkan</span>
              </div>
            </>
          ) : <p>{workflows ? "Tiada workflow aktif dalam skop anda." : "Data workflow tidak tersedia buat masa ini."}</p>}
        </Panel>

        <Panel aria-labelledby="service-status">
          <h2 id="service-status">Status</h2>
          <HubServiceStatus />
        </Panel>

        <Panel aria-labelledby="publication-progress">
          <h2 id="publication-progress">Progress</h2>
          {total > 0 ? (
            <>
              <strong className={styles.progressValue}>{Math.round(published / total * 100)}%</strong>
              <progress className={styles.progressBar} value={published} max={total} aria-label="Penerbitan workflow" />
              <p>{published} daripada {total} workflow aktif telah diterbitkan.</p>
            </>
          ) : <p>{workflows ? "Tiada workflow aktif untuk dikira." : "Progress tidak tersedia buat masa ini."}</p>}
        </Panel>
      </div>

      <nav className={styles.tools} aria-label="IT tools">
        <Link href="/mail">Kiswire Inbox</Link>
        <Link href="/tickets">Zammad ticket summary</Link>
        <Link href="/workflows">Workflows</Link>
        <Link href="/workflow-editor">Workflow Editor</Link>
        <Link href="/users">Users &amp; Roles</Link>
        <Link href="/collection-requests">Collection Requests</Link>
        <Link href="/database-assignments">Database Assignments</Link>
      </nav>
    </AppShell>
  );
}
