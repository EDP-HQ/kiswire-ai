import { AppShell } from "@factory_ai/ui";
import { DivisionDirectory } from "./DivisionDirectory";

export default function DivisionsPage() {
  return <AppShell title="IT Divisions">
    <h1>Divisions</h1>
    <DivisionDirectory />
  </AppShell>;
}
