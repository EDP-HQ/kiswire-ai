import { AppShell, ModuleLinks } from "@factory_ai/ui";
import Link from "next/link";

export default function Home() {
  return (
    <AppShell title="Finance" chatFirst>
      <h1>Finance Dashboard</h1>
      <ModuleLinks aria-label="Finance modules">
        <Link href="/workflows"><strong>Workflows</strong></Link>
      </ModuleLinks>
    </AppShell>
  );
}
