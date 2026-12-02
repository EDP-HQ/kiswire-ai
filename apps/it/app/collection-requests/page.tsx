import { AppShell } from "@factory_ai/ui";
import { CollectionRuns } from "./CollectionRuns";

export default function CollectionRequests() {
  return (
    <AppShell title="IT Collection Requests">
      <h1>Collection Requests</h1>
      <CollectionRuns />
    </AppShell>
  );
}
