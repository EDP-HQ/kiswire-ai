import { HubDocument } from "@factory_ai/ui";

export const metadata = { title: "Kiswire Maintenance" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <HubDocument modules={[
    { href: "/workflows", label: "Workflows" },
    { href: "/agent-machine-breakdown.workflows", label: "Machine Breakdown" },
  ]}>{children}</HubDocument>;
}
