import { AppShell } from "@factory_ai/ui";
import Link from "next/link";

export default function Home() {
  return (
    <AppShell title="Production">
      <h1>Production Dashboard</h1>
      <Link href="/workflows">Production Workflows</Link>
    </AppShell>
  );
}
