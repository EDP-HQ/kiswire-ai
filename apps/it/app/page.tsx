import { AppShell } from "@factory_ai/ui";
import Link from "next/link";
import ZammadTicketLookup from "./ZammadTicketLookup";

export default function Home() {
  return (
    <AppShell title="IT (All Divisions)">
      <h1>IT Dashboard</h1>
      <p><Link href="/mail">Kiswire Inbox</Link></p>
      <ZammadTicketLookup />
    </AppShell>
  );
}
