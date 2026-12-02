import { AppShell } from "@factory_ai/ui";
import Link from "next/link";
import ZammadTicketLookup from "../ZammadTicketLookup";

export const metadata = { title: "Zammad Ticket Summary | Kiswire IT" };

export default function TicketsPage() {
  return (
    <AppShell title="IT Tickets">
      <Link href="/">IT Dashboard</Link>
      <h1>Tickets</h1>
      <ZammadTicketLookup />
    </AppShell>
  );
}
