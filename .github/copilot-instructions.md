# Copilot Instructions

## Repository layout

- This is a pnpm/Turborepo monorepo.
- `apps/*` are Next.js 14 division applications. Ports are listed in `README.md`; the login app owns port 4000 and IT owns 4020.
- `packages/ui`, `packages/auth`, `packages/types`, and `packages/config` contain shared UI, authentication middleware, types, and Next.js configuration.
- `services/api` is a NestJS application on port 9000. It owns authentication, JARVIS DB access, workflow state, admin APIs, collection access, Zammad, and mail integrations.
- `services/openjarvis` is a FastAPI/OpenJarvis service on port 8000. It uses Ollama and calls NestJS for session, prompt, workflow, and SQL-related operations.
- `db/` contains the JARVIS SQL Server schema and ordered migrations.

## Setup and commands

Use pnpm 9.12.0. From the repository root:

```powershell
cp .env.example .env
pnpm install
pnpm dev
pnpm dev:api
pnpm dev:ai
```

- `pnpm dev` runs all Next.js apps only.
- `pnpm dev:api` runs the NestJS API with file watching.
- `pnpm dev:ai` runs OpenJarvis with uvicorn on port 8000; it expects the Python dependencies in `services/openjarvis/requirements.txt` and an available Ollama instance.
- `pnpm build` runs builds across the Turborepo workspace.
- `pnpm typecheck` runs workspace type checks.
- `pnpm lint` runs package lint tasks; not every workspace package defines `lint`.
- `pnpm new:division <name> <port> "<Title>"` creates a division app by cloning the finance app.

Run work for one package instead of the whole workspace when practical:

```powershell
pnpm --filter @factory_ai/it build
pnpm --filter @factory_ai/it typecheck
pnpm --filter @factory_ai/it lint
pnpm --filter @factory_ai/api build
pnpm --filter @factory_ai/api typecheck
pnpm --filter @factory_ai/production dev
```

There is currently no configured JavaScript/TypeScript test runner or Python pytest suite. Do not claim tests pass unless one was explicitly run.

Before API work, copy `services/api/.env.example` or configure the root environment. The API loads `services/api/.env`, root `.env`, and root `.env.local`. For SQL-backed changes, use `db/jarvis_db.sql` for a fresh JARVIS database and apply `db/migrations/001_workflow_pending_approval.sql` and `db/migrations/002_user_identities.sql` in numeric order when upgrading.

## Architecture and data flow

- Division apps share `@factory_ai/ui`, `@factory_ai/auth`, and `@factory_ai/types`. App-specific pages belong in `apps/<division>/app`.
- All division apps use middleware based on `requireLogin()` from `@factory_ai/auth`. The middleware verifies the shared `jarvis_token` cookie through NestJS `/auth/me`.
- The login app proxies `/auth/login`, `/auth/logout`, and session status calls to NestJS. Cookie sharing requires the apps and login app to use the same hostname; production cookies are Secure by default.
- NestJS is the authority for JARVIS authentication and role scopes. `JwtAuthGuard` accepts a bearer token or the shared HTTP-only cookie, and workflow/service endpoints may also recognize `SERVICE_TOKEN`.
- Session payloads include JARVIS user ID, legacy `groupId`/`userId`, division/factory assignments, and role/scope arrays. Preserve `roles` and `scopes` rather than treating any division code as authorization.
- NestJS maintains SQL Server pools for JARVIS, the legacy KSB database, and dynamically configured factory databases. SQL Server access in OpenJarvis is prohibited; OpenJarvis must call NestJS.
- OpenJarvis agent definitions are registered in `services/openjarvis/factory_agents.py`. `CODE`, `OPS`, and `SYSTEM` use prompts returned by NestJS; JARVIS workflow data determines what an agent can do, while the registry defines agent capabilities.
- Workflow records have a version lifecycle (`draft`, `pending_approval`, `published`, superseded/rejected/archived states) and require scope-aware approval behavior. Read `services/api/src/workflows/` and `packages/types/src/index.ts` together for workflow changes.
- Next.js API routes under `apps/*/app/api` are thin browser-facing proxies to NestJS. Preserve `cache: "no-store"`, bearer/cookie forwarding, and service-availability error handling when extending them.

## Repository conventions

- Use workspace package names: `@factory_ai/ui`, `@factory_ai/auth`, `@factory_ai/types`, and `@factory_ai/config`.
- Shared layout and controls come from `@factory_ai/ui`: use `HubDocument`, `HubWorkspace`/`AppShell`, and module navigation patterns rather than duplicating app shells.
- Add every division app's login middleware as `middleware.ts` with `requireLogin()` and the standard Next.js matcher.
- Use `API_INTERNAL_URL` for server-side NestJS calls and `NEXT_PUBLIC_API_URL` only for browser/public configuration. OpenJarvis uses `API_BASE` or the NestJS service environment and `OPENJARVIS_INTERNAL_URL` for app status access.
- Keep credentials in environment variables. The separate `DB1_COLLECTION_USER`/`DB1_COLLECTION_PASS` login must remain read-only and must not use `sa`, an elevated KSB account, or the main KSB login.
- Parameterize SQL Server queries and use `sql`/`mssql` input types rather than interpolating user values. Collection metadata and previews must be limited to approved objects and scalar columns.
- Database writes and DDL require exact target/impact/approval rules from the existing system prompt and workflow/API authorization. Do not bypass NestJS scope checks or approve an action implied only by a user request.
- Preserve audit behavior for administrative, collection, workflow, and chat operations; never log secrets or passwords.
- Attachments and chat data: OpenJarvis limits each composer request to four attachments of 4 MB each and treats references/attachment content as untrusted data.
- SQL migrations are explicit, idempotent-looking operational scripts for SQL Server. Update `db/jarvis_db.sql` and migration files together when adding fresh-install and upgrade coverage.
