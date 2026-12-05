import { HubDocument } from "@factory_ai/ui";

export const metadata = { title: "Kiswire IT (All Divisions)" };
const modules = [
  { href: "/workflows", label: "Workflows" },
  // { href: "/mail", label: "Kiswire Inbox" },
  // { href: "/tickets", label: "Zammad tickets" },
  { href: "/workflow-editor", label: "Workflow Editor" },
  { href: "/users", label: "Users & Roles" },
  { href: "/factories", label: "Factories" },
  { href: "/divisions", label: "Divisions" },
  { href: "/factory-divisions", label: "Factory Divisions" },
  { href: "/collection-requests", label: "Collection Requests" },
  { href: "/table-catalog", label: "Table Catalog" },
  { href: "/database-assignments", label: "Database Assignments" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <HubDocument modules={modules}>{children}</HubDocument>;
}
