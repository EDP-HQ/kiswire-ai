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

DB: run db/jarvis_db.sql on the JARVIS_DB server first.
