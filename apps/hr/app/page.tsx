import { AppShell, ModuleLinks } from "@factory_ai/ui";
import Link from "next/link";

export default function Home() {
  return (
    <AppShell title="HR" chatFirst>
      <h1>HR Dashboard</h1>
      <ModuleLinks aria-label="HR modules">
        <Link href="/workflows"><strong>Workflows</strong></Link>
      </ModuleLinks>
    </AppShell>
  );
}
