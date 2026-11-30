# Factory AI Hub project requirements

This working requirements document is for the project team, division leads, and IT. It describes the expected behavior, the current implementation, and the decisions needed for the proposed pilot. See the [project overview](project-overview.md) for the system layout and the [project memo](../outputs/Factory%20AI%20Hub%20Project%20Memo.docx) for the pilot proposal.

## Goal and scope

Factory AI Hub gives factory staff a shared KSB sign-in and lets authorized users draft, review, and publish operational workflows within their assigned scope. The repository contains apps for Maintenance, Finance, Production, Quality, Inventory, HR, and IT. Division and factory availability also depends on the database configuration.

The proposed first pilot covers KSB sign-in, access administration, and workflow approval in one division. OpenJarvis chat replies and IT collection requests are later capabilities.

## Users and permissions

| User or role | Expected access |
| --- | --- |
| Signed-in KSB user | Receives a JARVIS profile on first successful sign-in. A home division and factory assignment can permit reads for the matching scope. |
| Division viewer (`division_viewer`) | Reads workflows and published versions in the permitted scope. |
| Division editor (`division_editor`) | Creates, edits, and submits drafts for the user's home division within the role grant's scope. |
| Cross-division editor (`cross_division_editor`) | Creates, edits, and submits drafts across divisions allowed by the grant. |
| Division approver (`division_approver`) | Reviews unpublished versions and publishes, rolls back, or archives workflows within the permitted scope. |
| IT administrator (`it_admin`) | Reviews, publishes, rolls back, and archives within the grant's scope. User and role administration requires a global grant with no factory or division restriction. |

The API enforces permissions using the user's current profile, home assignment, and applicable role grants. A workflow belongs to a division and may also be specific to a factory. Revoking a role removes the capabilities granted by that role. A home assignment or another applicable grant may still permit reads. The division app middleware currently verifies sign-in, with data and action permissions enforced by the API. See the [workflow service](../services/api/src/workflows/workflows.service.ts) and [admin controller](../services/api/src/admin/admin-users.controller.ts).

## Functional requirements

### Sign-in and user administration

- **AUTH-01** — Sign in with a KSB group ID, user ID, and password. Accept only valid credentials for an active KSB account. Use a read-only connection to the KSB identity source.
- **AUTH-02** — Map each KSB group ID and user ID pair to its own JARVIS profile. Give a first-time profile no role grants. Preserve existing JARVIS profiles and their role grants during the identity migration.
- **AUTH-03** — Issue an eight-hour HttpOnly browser session cookie. Share the login across division apps on the same hostname, route users to their assigned division when available, and clear the cookie on sign-out. Recheck account and role information through the API for protected requests.
- **AUTH-04** — Let a global IT administrator list users and grants, set home division and factory assignments, and grant or revoke roles. Record administration changes in the audit log.

**Current state.** Browser sign-in and session verification are implemented. The administration API is implemented, and the IT Users & Roles screen is a placeholder. See the [API setup and sign-in notes](../README.md#nestjs-api) and [IT users page](../apps/it/app/users/page.tsx).

### Workflow management

- **WF-01** — Let signed-in users find and open active workflows within their permitted scope. Support filtering by division or factory. Show published definitions and restrict unpublished versions to users with edit or approval permission for that workflow.
- **WF-02** — Let authorized editors create a workflow with a code, name, division, and JSON definition. Allow an optional factory, description, and change note. Create draft version 1 with the workflow and support later drafts from the published definition or a supplied definition.
- **WF-03** — Keep at most one draft or version awaiting publication per workflow. Allow changes to the definition while the version is a draft. Submitting the draft places it in pending approval.
- **WF-04** — Let an authorized approver publish the submitted version. Record who approved it and when, make it the current version, and retain the previous published version in history.
- **WF-05** — Let an authorized approver restore an earlier published definition by creating and publishing a new version. Allow workflow archival and remove archived workflows from active reads.
- **WF-06** — Record workflow changes in the audit log. Apply each workflow change and its audit record together.

**Current state.** The workflow API is implemented. The division workflow screens and the IT workflow editor are placeholders. See the [workflow controller](../services/api/src/workflows/workflows.controller.ts), [example division workflow page](../apps/maintenance/app/workflows/page.tsx), and [IT workflow editor page](../apps/it/app/workflow-editor/page.tsx).

### OpenJarvis and collection requests

- **AI-01** — Require a valid user bearer token for chat requests. Verify the session through NestJS, pass the verified session to the selected agent, and log the agent name and user identifiers. A configured service token allows OpenJarvis to retrieve a published workflow through NestJS.
- **AI-02** — Return an agent reply once a reply handler is available. The project memo proposes validating replies in a separate milestone. The handlers, supported use cases, and acceptable outputs still need to be defined for that milestone.
- **SQL-01** — For the planned IT collection request feature, capture requests to add, change, or delete data across the five factory databases. Require division approver and IT approval before executing the change through NestJS. Use allow-listed, parameterized statements, record execution in the audit log, and use read-only accounts for read-only views on other SQL Servers.

**Current state.** OpenJarvis session verification and agent routing are implemented. The registered agents do not yet return replies. The collection requests page and API module are placeholders. See the [OpenJarvis service](../services/openjarvis/main.py) and [collection request notes](../services/api/src/sql-requests/README.md).

## Approval gate and audit log pattern

### Approval gate

| Operation | Gate | Effect |
| --- | --- | --- |
| Workflow publication (implemented) | A scoped editor submits a draft to `pending_approval`. A division approver or IT administrator with the required scope publishes that version. The API also accepts an existing version in the `approved` state. | Publication records the approver and timestamp, makes the version current, and archives the previous published version. The current published definition stays available while a draft is under review. |
| Workflow rollback or archival (implemented) | NestJS checks the caller's publish permission for the workflow's division and factory scope. | Rollback publishes a new version copied from an earlier published definition. Archival removes the workflow from active reads. |
| Home assignment and role changes (implemented) | NestJS requires a global IT administrator. | The administrator applies the change directly and the API records it in the audit log. |
| Factory database collection request (planned) | Record the requester, factory, division, and exact requested change. Require both division approver and IT approval for that change before execution. A change to the request after approval requires fresh approval. | NestJS executes the approved operation using an allow-listed, parameterized statement and records the execution result. |

Enforce gates in NestJS using the actor's current permissions, the target scope, and the stored state. A publication request for a draft that has yet to be submitted, or from an actor outside the required approval scope, must leave the current published version intact. See the [workflow service](../services/api/src/workflows/workflows.service.ts) and [collection request notes](../services/api/src/sql-requests/README.md).

### Audit log

- **Record the actor, target, action, and time.** The current writer stores the acting JARVIS user ID, entity type, entity ID, and action in `JARVIS_DB.dbo.audit_log`. The database supplies the UTC timestamp. For workflow actions, the entity ID is the workflow ID. Version-level approval information is stored in workflow history.
- **Commit the change and its audit entry together.** Workflow and user administration changes write their audit entry in the same JARVIS transaction. If the audit insert fails, the change rolls back. Examples include workflow `submit`, `publish`, `rollback`, and `archive`, plus role `grant` and `revoke`.
- **Link collection request events by request ID.** For the planned collection request feature, record submission, each approval decision, and the execution result against the same request. Record the factory and division and include enough detail to identify the approved operation and outcome. Exclude passwords, tokens, and sensitive field values from audit details.
- **Reconcile execution across databases.** A factory database write and a JARVIS audit write can fail separately. Use a durable execution reference to reconcile the outcome before retrying. A retry must avoid applying a change twice.

The schema supports optional `factory_id`, `division_id`, and `detail` fields. The current audit writer leaves those fields empty. See the [audit schema](../db/jarvis_db.sql) and [audit writer](../services/api/src/db/db.service.ts).

## Data, deployment, and operations

- Use the KSB database as the read-only source for authentication and `JARVIS_DB` for profiles, identity mappings, factories, divisions, grants, workflow definitions and versions, and audit events. Keep passwords out of JARVIS profiles, session tokens, and agent logs.
- For a fresh installation, initialize an empty `JARVIS_DB` with the main schema. For an existing installation, apply pending migrations in order before starting the updated API. Verify that existing identity mappings and role grants are preserved.
- Configure database credentials, the JWT signing secret, and any service token through environment settings. Host the login and division apps on the same hostname for the shared cookie and use HTTPS for production cookies. Configure the internal API address where it differs from the local default.
- Check the NestJS process with `GET /` and the JARVIS database connection with `GET /health`. OpenJarvis exposes its own `GET /health`.

See the [setup guide](../README.md), [database schema](../db/jarvis_db.sql), and [migration files](../db/migrations).

## Proposed pilot acceptance

| Check | Expected result |
| --- | --- |
| Upgrade an existing test database | The identity migration completes and existing JARVIS accounts retain their mappings and role grants where present. |
| Sign in with a first-time KSB account | The user receives a distinct JARVIS profile with no initial role grants. |
| Grant and revoke a scoped pilot role | The user can perform a role-dependent action after the grant and can no longer perform it after revocation. A user outside the workflow scope cannot access its definition. |
| Complete a representative workflow | An editor creates and submits a draft, an authorized approver publishes it, and users in the intended scope can read the published definition. The workflow history and audit log reflect the changes. |
| Attempt to bypass the workflow approval gate | An attempt to publish an unsubmitted draft or publish without the required scoped role is rejected. The current published version remains the same. |
| Verify audit records for successful changes | Submission, publication, and role changes produce audit entries with the acting user, target, action, and UTC timestamp. Workflow history identifies the published version and approver. |

## Decisions to confirm

- Name the pilot division and lead, identify the pilot accounts, and choose the representative workflow.
- Decide whether the pilot will exercise the existing APIs or requires the workflow and administration screens to be connected first.
- Confirm whether approvers need rejection, return-for-edit, or restrictions on approving their own drafts. The current API supports submission and publication.
- Define which agent use cases, data sources, and actions belong in the reply milestone. Confirm the allowed operations and approval rules for collection requests before implementation.
- Confirm production ownership and measurable operating targets, including availability, response time, audit retention, and backup and recovery.
