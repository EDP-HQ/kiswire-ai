import { AppShell, ModuleLinks } from "@factory_ai/ui";
import Link from "next/link";

export default function Home() {
  return (
    <AppShell title="Quality" chatFirst>
      <h1>Quality Dashboard</h1>
      <ModuleLinks aria-label="Quality modules">
        <Link href="/workflows"><strong>Workflows</strong></Link>
      </ModuleLinks>
    </AppShell>
  );
}
