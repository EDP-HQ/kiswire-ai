export type RoleCode =
  | "it_admin" | "division_editor" | "division_approver"
  | "cross_division_editor" | "division_viewer" | "sql_executor";

export interface Scope { role: RoleCode; divisionId: number | null; factoryId: number | null }

export interface Session {
  sub: number; username: string;
  displayName: string;
  groupId: string | null; userId: string | null;
  divisionCode: string | null;
  divisionId: number | null; factoryId: number | null;
  roles: RoleCode[]; scopes: Scope[];
}

export type StepType = "input" | "approval" | "agent" | "notify" | "sql";
export interface WorkflowStep { id: string; type: StepType; label?: string; role?: string; agent?: string; action?: string }
export interface WorkflowDefinition {
  trigger: { type: "form" | "schedule" | "voice" | "file"; formId?: string };
  steps: WorkflowStep[];
  transitions: { from: string; to: string; when?: string }[];
}
export type VersionStatus = "draft" | "pending_approval" | "published" | "superseded" | "rejected";

export interface ZammadTicketSummary {
  number: string;
  title: string;
  url: string;
  state: string | null;
  group: string | null;
  owner: string | null;
  request: string | null;
  latestUpdate: string | null;
}

export interface FactoryMailItem {
  uid: number;
  subject: string;
  sender: string | null;
  receivedAt: string | null;
  unread: boolean;
}

export interface FactoryInbox {
  uidValidity: string;
  messages: FactoryMailItem[];
}

export interface FactoryMailMessage extends FactoryMailItem {
  body: string | null;
  truncated: boolean;
}
