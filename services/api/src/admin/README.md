# Admin data API

Use a signed-in session with a global `it_admin` grant. Session cookies and bearer
session tokens are supported. The catalog uses the table names from `JARVIS_DB`.

| Method and path | Result |
|---|---|
| `GET /admin/data` | Lists each resource, its ordered key columns, and its writable fields. |
| `GET /admin/data/:table?offset=0&limit=25` | Returns `{ items, nextOffset }` in primary-key order. `limit` can be 1–100. |
| `GET /admin/data/:table/:key` | Returns a record. Join composite key values with `:`, for example `factory_divisions/2:4`. |
| `POST /admin/data/:table` | Creates a record and returns its key fields. |
| `PATCH /admin/data/:table/:key` | Updates the submitted writable fields and returns the key fields. |

Use database column names in JSON request bodies. Send a SQL `BIGINT` as a decimal
string to preserve precision. JSON columns accept a JSON value or serialized JSON
text. Fields omitted from a create request use the database defaults when present.
Successful writes and their audit entries commit together.

```http
POST /admin/data/ai_agent_registry
Content-Type: application/json

{"code":"MAINTENANCE","name":"Maintenance","agent_type":"department"}
```

The catalog covers factories, divisions, their mappings, users, roles, permission
definitions and mappings, workflows and versions, audit history, and all 15 AI
tables. Continue using `/admin/users` for user and role grants and `/workflows` for
workflow changes. The permission tables store catalog data. Existing authorization
uses role grants and scopes.

AI writes manage configuration and persisted records. A staging record starts in
`pending`, a process run starts in `draft`, and a knowledge note starts in `draft`.
Tool targets and file paths are stored as metadata. The current OpenJarvis chat
service continues to use its existing in-code agent registry.
