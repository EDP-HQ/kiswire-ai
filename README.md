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
| apps/it | 4020 |
| services/openjarvis | 8000 |
| services/api (NestJS) | 9000 |

## Start
    cp .env.example .env
    pnpm install
    pnpm dev            # all Next.js apps
    pnpm dev:api        # NestJS API
    pnpm dev:ai         # OpenJarvis (python)
    pnpm new:division   # add another division app (4007-4019)

## NestJS API

Copy `.env.example` to `.env` in the repository root. Set `JWT_SECRET` to a random
secret shared with the Next.js apps. Set the `JARVIS_*` variables for the control
database and the `KSB_*` variables for the read-only KSB login connection.

The API uses the schema in [db/jarvis_db_basic.sql](db/jarvis_db_basic.sql).
For a fresh installation, create an empty `JARVIS_DB` and run that script first.
Then run [the workflow status migration](db/migrations/001_workflow_pending_approval.sql).
For an existing installation of the basic schema, apply only the migration.

Run `pnpm dev:api`. `GET /` reports whether the process is running, and `GET /health`
checks the JARVIS database connection.

- `POST /auth/login` accepts `username` and `password`. It expects
  `USERID`, `USERNAME`, `PASSWORD`, and `ISACTIVE` in `KSB.dbo.TBLZUSER`,
  with passwords stored as bcrypt hashes. The verified KSB user ID is the
  username in JARVIS. First login creates a profile without role grants.
  Provision the first active `it_admin` with a database grant whose factory
  and division are both `NULL`.
- `/admin/users` lists users and role grants, updates home assignments, and
  grants or revokes roles. It requires a global `it_admin` grant.
- `/workflows` supports scoped reads, drafts, approval submission, publication,
  rollback, and archival. When `SERVICE_TOKEN` is set in the API and OpenJarvis,
  OpenJarvis can use it to read published definitions via `GET /workflows/:id`.
