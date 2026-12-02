import { AppShell, ModuleLinks } from "@factory_ai/ui";
import Link from "next/link";

export default function Home() {
  return (
    <AppShell title="Production" chatFirst>
      <h1>Production Dashboard</h1>
      <ModuleLinks aria-label="Production modules">
        <Link href="/workflows"><strong>Production Workflows</strong></Link>
      </ModuleLinks>
    </AppShell>
  );
}
