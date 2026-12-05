# Factory AI Hub project overview

## Purpose

Factory AI Hub is an internal platform for factory operations. It provides a shared KSB sign-in for division apps, a central API for managing operational workflows, and a service for routing authenticated requests to division-oriented AI agents.

Division staff use the apps for their own areas. Workflow editors prepare drafts, authorized approvers publish them, and IT administrators manage user access and home assignments.

## System components

| Component | Responsibility | Local port |
| --- | --- | --- |
| [Login app](../apps/login) | Shared sign-in and routing to the user's assigned division app | 4000 |
| [Division apps](../apps) | Next.js apps for Maintenance, Finance, Production, Quality, Inventory, HR, and EDP | 4001–4006 and 4099 |
| [NestJS API](../services/api) | Authentication, user and role administration, workflow versions, and audit records | 9000 |
| [OpenJarvis](../services/openjarvis) | Python FastAPI service that verifies user sessions and routes chat requests to registered agents | 8000 |
| [SQL Server setup](../db) | Schema and migrations for `JARVIS_DB`, which stores user profiles, role grants, workflow versions, and audit records | — |
| [Shared packages](../packages) | Authentication helpers, UI components, types, and TypeScript configuration | — |

The repository uses pnpm workspaces and Turborepo. From the repository root,
run `pnpm dev` to start all Next.js apps, `pnpm dev:4000` to start only Login,
or `pnpm dev:4099` to start only EDP. The API and OpenJarvis use the separate
commands `pnpm dev:api` and `pnpm dev:ai`. See the [root README](../README.md)
for environment settings, ports, and database setup.

## Current capabilities

- **Sign-in and access.** The NestJS API checks KSB credentials through a read-only connection to `ksbcimdb`. Each KSB group ID and user ID pair maps to a JARVIS profile. A first sign-in creates a profile without role grants. IT administrators assign roles and home divisions or factories through the admin API.
- **Workflow management.** The NestJS API supports scoped reads, draft versions, submission for approval, publication, rollback, and archival. Access depends on the user's role and the workflow's division or factory scope. The division workflow screens and IT administration screens are currently placeholders.
- **AI chat.** OpenJarvis validates the user's bearer token through the NestJS API and passes the verified session to the selected agent. The agent uses local Ollama for single-turn text replies.
- **Collection requests.** The planned IT process covers approval and auditing of data changes across factory databases. The IT page and NestJS module are placeholders. See the [collection request notes](../services/api/src/sql-requests/README.md).

## Proposed pilot

The [project memo](../outputs/Factory%20AI%20Hub%20Project%20Memo.docx) proposes starting with one division. The pilot would verify that existing role grants survive the identity migration, a new KSB user gains and loses division access as roles are granted and revoked, and a representative workflow goes from draft through publication and becomes visible to the intended division. The memo proposes testing agent replies once a reply handler is available.
