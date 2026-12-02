import { AppShell } from "@factory_ai/ui";
import { UserDirectory } from "./UserDirectory";

export default function Users() {
  return (
    <AppShell title="IT Users & Roles">
      <h1>Users & Roles</h1>
      <UserDirectory />
    </AppShell>
  );
}
