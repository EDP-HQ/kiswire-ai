# IT Collection: Table Catalog

## Scope and launch checks

The catalog reads visible **tables** from the configured DB1 collection connection and displays the database name reported by SQL Server. IT Admins can filter by database, factory, division, role and review status. The collector uses the dedicated read-only login and sends only metadata to the local model. Factory, division and role tags describe potential use. They have no effect on access. An empty list displays as Unknown.

For an existing JARVIS database, review and apply migration `004_it_catalog_classifications.sql` under the normal DBA change process. Fresh installs get the table from `db/jarvis_db.sql`. Start NestJS, OpenJarvis, the local Ollama model, and the IT web app. Open **IT → Table Catalog** as a global IT admin.

## From click to saved record

1. **Next.js**. `apps/it/app/table-catalog/Catalog.tsx` lists visible tables and submits selected or matching unclassified tables at most six at a time. `apps/it/app/api/table-catalog/route.ts` checks cookie and origin and proxies to NestJS.
2. **NestJS access**: `services/api/src/collection/table-catalog.controller.ts` requires a global IT admin for list/classify/review. Batch input is validated. Python receives a short-lived single-use capability, not the IT user's token.
3. **NestJS collection**. `services/api/src/db/db.service.ts` reads SQL system-catalog metadata, with a maximum of 16 column names per table for the model. `services/api/src/collection/table-catalog.service.ts` matches the source signature, loads factory, division and role choices from JARVIS_DB, and records the batch start in `audit_log`.
4. **Python / OpenJarvis**: `services/openjarvis/main.py` wires `collectors/table_catalog.py`. Python exchanges the capability for the metadata and sends it to the configured **loopback** Ollama endpoint. It logs the same run ID at model start, completion, or failure, with no prompt, credential, or source values.
5. **NestJS validation and save**: The API requires one result per table and validates each proposed ID. A malformed batch saves nothing. A successful batch saves drafts and its completion event in one transaction in JARVIS_DB. A later run skips saved drafts rather than replacing them. If the browser disconnects, refresh and resume the unclassified list.
6. **IT review**. Global IT Admins can edit factory, division and role tags and the review note. The source database comes from the collected metadata. The original AI draft is retained. NestJS validates tags, checks the edit version and records edits in the audit log. Older drafts and reviews display Unknown for roles until an admin adds role tags.

## Audit lookup

The UI's **Recent catalog activity** shows recent starts, failures, completions, and reviews. The table row retains its draft run ID, and later review events use that same ID. Match a batch UUID against Python's `table_catalog run=<UUID>` log lines. Read-only JARVIS query:

```sql
SELECT TOP (50) id, user_id, entity_id, action, detail, created_at
FROM dbo.audit_log
WHERE entity = 'table_catalog'
ORDER BY id DESC;
```

The SQL audit stores actor, timestamp, status and counts for classification and the selected tags/version for reviews. Python console logs follow the deployment's log retention policy. This is not a line-by-line execution recorder for the rest of the API or Python service.

## Smoke tests without production services

From the repository root, run `node services/api/test/table-catalog.smoke.cjs`. From `services/openjarvis`, run `python -B test_table_catalog_smoke.py` with OpenJarvis dependencies installed. The tests substitute the database and model; they do not run SQL or contact Ollama.

## Acceptance check

Use a test JARVIS database and a read-only approved DB1 login. Classify one known table first and verify a completed audit event and matching Python run ID. Reload, edit the factory/division tags and save, then reload to confirm both draft and reviewed values. Re-run the unclassified batch and verify the reviewed item is unchanged. Confirm a non-global admin cannot call list/classify/review and that Ollama failure leaves the batch unclassified. Check known examples against actual usage before scaling to all visible tables.

