import { AppShell, ModuleLinks } from "@factory_ai/ui";
import Link from "next/link";

export default function Home() {
  return (
    <AppShell title="Inventory" chatFirst>
      <h1>Inventory Dashboard</h1>
      <ModuleLinks aria-label="Inventory modules">
        <Link href="/workflows"><strong>Workflows</strong></Link>
      </ModuleLinks>
    </AppShell>
  );
}
