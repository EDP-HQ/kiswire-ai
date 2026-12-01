import { AppShell } from "@factory_ai/ui";
import Link from "next/link";
import KiswireInboxView from "./KiswireInboxView";

export default function MailPage() {
  return (
    <AppShell title="IT (All Divisions)">
      <Link href="/">IT Dashboard</Link>
      <h1>Kiswire Inbox</h1>
      <KiswireInboxView />
    </AppShell>
  );
}
