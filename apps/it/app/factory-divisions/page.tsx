import { AppShell } from "@factory_ai/ui";
import { FactoryDivisionDirectory } from "./FactoryDivisionDirectory";

export default function FactoryDivisionsPage({ searchParams }: { searchParams: { factory?: string } }) {
  return <AppShell title="IT Factory Divisions">
    <h1>Factory Divisions</h1>
    <FactoryDivisionDirectory initialFactory={searchParams.factory ?? ""} />
  </AppShell>;
}
