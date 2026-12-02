import { AppShell, ModuleLinks } from "@factory_ai/ui";
import Link from "next/link";

export default function Home() {
  return (
    <AppShell title="Maintenance" chatFirst>
      <h1>Maintenance Dashboard</h1>
      <ModuleLinks aria-label="Maintenance modules">
        <Link href="/workflows"><strong>Workflows</strong></Link>
      </ModuleLinks>
    </AppShell>
  );
}
