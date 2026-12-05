import { AppShell } from "@factory_ai/ui";
import { DatabaseAssignments } from "./DatabaseAssignments";

export default function DatabaseAssignmentsPage() {
  return <AppShell title="IT Database Assignments">
    <h1>Database Assignments</h1>
    <DatabaseAssignments />
  </AppShell>;
}
