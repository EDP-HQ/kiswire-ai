import { HubDocument } from "@factory_ai/ui";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <HubDocument>{children}</HubDocument>;
}
