import { AppShell } from "@factory_ai/ui";
import ZammadTicketLookup from "./ZammadTicketLookup";

export default function Home() {
  return (
    <AppShell title="IT (All Divisions)">
      <h1>IT Dashboard</h1>
      <ZammadTicketLookup />
    </AppShell>
  );
}
