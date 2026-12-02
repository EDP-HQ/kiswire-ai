import { HubDocument } from "@factory_ai/ui";

export const metadata = { title: "Kiswire Production" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <HubDocument>{children}</HubDocument>;
}
