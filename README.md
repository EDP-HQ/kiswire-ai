# Factory AI Hub (Turborepo)

| Service | Port |
|---|---|
| apps/login | 4000 |
| apps/maintenance | 4001 |
| apps/finance | 4002 |
| apps/production | 4003 |
| apps/quality | 4004 |
| apps/inventory | 4005 |
| apps/hr | 4006 |
| apps/it (EDP) | 4099 |
| services/openjarvis | 8000 |
| services/api (NestJS) | 9000 |

## Start
    cp .env.example .env
    pnpm install
    pnpm dev            # all Next.js apps (not the API or AI service)
    pnpm dev:4000       # login app only (port 4000)
    pnpm dev:4099       # EDP app only (port 4099)
    pnpm dev:api        # NestJS API
    pnpm dev:ai         # OpenJarvis (python)
    pnpm new:division   # add another division app (4007-4019) with workflow template

Use `pnpm dev:4000` or `pnpm dev:4099` when you want to run only the login
or IT app. Run `pnpm dev` to start every Next.js app together. The API and
OpenJarvis run separately with `pnpm dev:api` and `pnpm dev:ai`.

## Shared workflow tools

`packages/shared/registry/tools.registry.json` defines the five standard tools
once for all workflows. Workflow definitions reference tools by ID and may list
extra tools or remove standard tools. The shared
`workflow.schema.json` is the standard format for every workflow JSON, and
`workflow.template.json` is the starting point for new app workflows. Each JSON
requires metadata, factory and division scope, a trigger, tool adjustments,
agents, steps, and governance. Workflow specific forms, human gates, and
checklists are optional. `pnpm new:division` seeds the new division with the
incoming inspection workflow template; it does not duplicate the tool registry.
The Quality app on port 4004 reads its local Incoming QC definition on its
Workflows page. Publishing an executable workflow still uses the NestJS workflow
API and its JARVIS database versioning and approval process.
The Maintenance app on port 4001 reads the shared machine-breakdown checklist
and standard tool registry. Its agent produces a draft; supervisor approval
remains outside the form.
The local Machine Breakdown definition and form live in
`apps/maintenance/app/workflows/agent-machine-breakdown.workflows/`. The
`/workflows` page lets division members request definitions, shows their
approval status, and lets authorized approvers publish them. A published
Machine Breakdown workflow opens from the Maintenance app navigation.

## NestJS API

For a fresh setup, copy `.env.example` to `.env` in the repository root.
NestJS also reads root `.env.local` for settings missing from `.env` files.
services/api/.env.example

Set a random `JWT_SECRET` for NestJS, the `JARVIS_*` variables for the control
database, and the `FACTORY_*` variables for the read-only connection.

The Next.js apps use `API_INTERNAL_URL` to reach NestJS when it differs from the default
`http://localhost:9000`. 

Supply it in the apps' environment at deployment.

For a fresh installation, create an empty `JARVIS_DB` and run
[db/jarvis_db.sql](db/jarvis_db.sql) as one batch. It includes the complete schema,
seed data, and factory sign-in group setup.

For an existing installation, apply only pending migrations in order. The
[workflow status migration](db/migrations/001_workflow_pending_approval.sql)
updates workflow states, and the
[user identity migration](db/migrations/002_user_identities.sql)
creates the global `dbo.user_identities` table or renames the existing
`dbo.ksb_user_identities` table in place, preserving its mappings. The factory sign-in group migration adds the editable two-digit Group ID to existing installations. Apply pending migrations
before starting the updated API. The sign-in page lists active factories with a
Group ID configured in IT → Factories.

Run `pnpm dev:api`. `GET /` reports whether the process is running, and `GET /health`
checks the JARVIS database connection.

- `POST /auth/login` accepts JSON with `groupId`, `userId`, and `password`.
  NestJS reads `ksbcimdb.dbo.tblZUser` by `GroupID` and `UserID`, requires
  `UseYN = 'Y'`, and compares the submitted password exactly with the legacy
  `PWord` value. Grant the KSB connection account read access to the required
  columns. NestJS keeps passwords out of JARVIS profiles, session tokens, and
  agent logs.
- On first login, each `GroupID` and `UserID` pair gets its own JARVIS
  profile without role grants. Existing JARVIS accounts and their grants
  stay attached to those accounts. An administrator can grant roles to
  verified Factory profiles using their JARVIS user IDs. A global `it_admin`
  grant has both factory and division set to `NULL`.
- NestJS issues an eight-hour HttpOnly session cookie. Browser login proxies
  the cookie through the login app. The division apps check the session against
  NestJS at `GET /auth/me`, which loads current account and role information.
  Next.js code can use the session's `sub` (JARVIS ID), `groupId`, `userId`,
  and `displayName` to identify a signed-in KSB user.
  The login and division apps must share a hostname to share the cookie across
  ports. Production cookies require HTTPS by default.
- `POST /auth/logout` with JSON clears the browser cookie. The login app exposes
  the same operation at `POST /api/logout`. If an API client keeps a bearer
  token from login, that token expires after eight hours.
- `/admin/users` lists users and role grants, updates home assignments, and
  grants or revokes roles. It requires a global `it_admin` grant.
- `/admin/data` lists the SQL resources available to a global `it_admin`, including
  the 15 AI tables. It exposes paginated reads, record lookup, and validated writes
  for the fields listed in its catalog. See the [admin data API](services/api/src/admin/README.md).
- `/workflows` supports scoped reads, drafts, approval submission, publication,
  rollback, and archival. When `SERVICE_TOKEN` is set in the API and OpenJarvis,
  OpenJarvis can use it to read published definitions via `GET /workflows/:id`.

## Zammad ticket summaries

Sign in to the EDP app on port 4099 with a global `it_admin` account and use
the **Zammad ticket summary** link on the dashboard. Enter the displayed ticket number,
for example `6713452`. The result shows the original request, the latest distinct
update when available, the ticket status, group and owner, and a link to Zammad.

Set the following in the **NestJS server environment** or in
`services/api/.env`, then restart the API:

- `ZAMMAD_BASE_URL` is the HTTPS base URL of the helpdesk, without
  `/api/v1` or a dashboard fragment.
- `ZAMMAD_API_TOKEN` is an API access token from a dedicated Zammad account
  with read access to the intended ticket groups. The helpdesk must allow token
  authentication.

The backend uses GET requests to Zammad to find an exact ticket-number match
and read its article text. It extracts a concise summary locally, without
downloading attachments or sending ticket text to an external AI service.

## Factory Inbox

  Open **Factory Inbox** from the IT dashboard. It lists the latest 25 Inbox
messages and opens a plain-text preview without marking mail as read. The
integration fetches message text without downloading attachment parts or
loading remote images.

Configure these values in the NestJS service environment or in the ignored
`services/api/.env` file, then restart the API:

- `FACTORY_MAIL_IMAP_HOST` and `FACTORY_MAIL_IMAP_PORT` default to
  `mail.kiswiresea.com` and `993`. Use the mail administrator's TLS IMAP
  hostname and port if they differ. The server certificate must validate.
- `FACTORY_MAIL_USERNAME` and `FACTORY_MAIL_PASSWORD` are the authorized
  mailbox's IMAP credentials. Use the complete mailbox address as the username.
- `FACTORY_MAIL_JARVIS_USER_ID` is the numeric JARVIS user ID (`sub` in
  `GET /auth/me`) of the one signed-in account allowed to read this mailbox.

The NestJS host needs network access to the IMAP listener, and IMAP must be
enabled for the selected mailbox. On Windows, check connectivity from that
host with `Test-NetConnection mail.factory.com -Port 993`.

## OpenJarvis chat

See the [OpenJarvis module structure](services/openjarvis/README.md) for the
Python packages used to plan discovery, collection, Knowledge and scheduling.

The shared status strip shows JARVIS server status and agent activity to
users with a global `it_admin` grant. NestJS and OpenJarvis check this grant for status reads and new event streams. NestJS
reads OpenJarvis at `OPENJARVIS_INTERNAL_URL` (default
`http://127.0.0.1:8000`). The status response reports service and model
availability, agent names, and whether each agent is handling a request.
The strip receives activity changes over server-sent events and falls back
to periodic status checks if the stream disconnects.
Agent activity reflects the OpenJarvis process serving the status request.
Long-lived status streams reconnect to recheck access.

The signed-in **Ask JARVIS** composer accepts a question, a web reference,
and up to four attachments of 4 MB each. It extracts text from PDF, DOCX,
XLS/XLSX and supported text files. Legacy DOC requires `antiword` on the
OpenJarvis host. Images and camera captures require a locally installed
Ollama vision model selected with `OLLAMA_VISION_MODEL` in the OpenJarvis
process environment. Web links are passed as references. The composer
does not fetch web pages.

`POST /chat` accepts `division` and `message` with the signed-in user's
bearer token. OpenJarvis validates the token through NestJS.
It passes the verified session to the selected agent and logs the agent name,
JARVIS user ID, group ID, and user ID for each authenticated request.
The agent sends its instructions and the user's message to Ollama for a
single-turn text reply. The session stays in OpenJarvis.

Select the TypeScript prompts with `division` set to `CODE`, `OPS`, or
`SYSTEM`. For these agents, NestJS verifies the session and supplies the
selected prompt from `services/api/src/system_prompt.ts`. The Ops prompt
includes the BW Stock Report Adjustment workflow and can summarize a
completed request for review.

Start Ollama on the same machine as OpenJarvis and make the default model
available with `ollama pull qwen3:4b-instruct`. Start NestJS with `pnpm dev:api` and
OpenJarvis with `pnpm dev:ai` in separate terminals. Install the OpenJarvis
Python dependencies from `services/openjarvis/requirements.txt` and activate
your Python environment before running `pnpm dev:ai`.

OpenJarvis defaults to `OLLAMA_BASE_URL=http://127.0.0.1:11434` and
`OLLAMA_MODEL=qwen3:4b-instruct`. To override them, set those variables in the
OpenJarvis process environment before starting it.

Send an authenticated `POST http://127.0.0.1:8000/chat` with the JSON body
`{"division":"GENERAL","message":"Say hello in one sentence."}`. The response
contains `agent` and `reply`.

To try the adjustment workflow, send this body with the same bearer token.
Because chat is single-turn, include all request details together when asking
for a complete request summary.

```json
{
  "division": "OPS",
  "message": "Help me prepare a Stock Report Adjustment request. What details do you need?"
}
```
