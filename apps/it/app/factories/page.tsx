import { AppShell } from "@factory_ai/ui";
import { FactoryDirectory } from "./FactoryDirectory";

export default function FactoriesPage() {
  return (
    <AppShell title="IT Factories">
      <h1>Factories</h1>
      <FactoryDirectory />
    </AppShell>
  );
}
