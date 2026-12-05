# IT Collection: Table Catalog

## Scope and launch checks

The catalog connects through `DB1_DATABASE` (`master` by default) to discover user databases on the configured SQL Server. It lists the databases visible to the DB1 reader and reports when a database is inaccessible or its metadata query fails. It catalogs user tables, views, functions and stored procedures in the accessible databases. IT Admins can filter by database, object type, factory, division, role and review status.

The collector sends object names, types, column and parameter names to the local model. Factory, division and role tags describe potential use and have no effect on access. An empty list displays as Unknown. Factory sign-in uses `LOGIN_DATABASE`. The single-database Collection Requests counts and previews use `ksbcimdb` when discovery starts in `master`.

For an existing JARVIS database, review and apply migration `004_it_catalog_classifications.sql` under the normal DBA change process. Fresh installs get the table from `db/jarvis_db.sql`. Start NestJS, OpenJarvis, the local Ollama model, and the IT web app. Open **IT → Table Catalog** as a global IT admin.

**Classify all databases** runs on the API server and processes unclassified objects across the accessible databases. The progress table shows saved classifications, total objects and remaining objects in each database. Closing the browser leaves the run active. If the API restarts or a run stops, clicking **Classify all databases** again uses the saved drafts to resume unfinished work.

Global IT admins can use **Edit** on any visible object to save a manual classification before an AI draft exists. The classification counts toward database progress and is recorded in the catalog audit. Existing installations require migration `009_manual_catalog_classifications.sql`.

**IT → Database Assignments** lets global IT admins record which factory and division use a DB1 database. A database can have several assignments. Each factory and division pair must already be active in the Hub. Assignments are stored in JARVIS_DB and changes are audited. The page requires migration `005_it_database_assignments.sql` on existing installations.

Use **IT → Factories** to create and edit factories and **IT → Factory Divisions** to add or edit links to active divisions. The Hub blocks edits to links used by records such as user roles, workflows or database assignments. Global IT admins can add a separate link when the existing one is still in use.

## From click to saved record

1. **Next.js**. `apps/it/app/table-catalog/Catalog.tsx` lists database status and visible objects, and submits selected or matching unclassified objects in batches. `apps/it/app/api/table-catalog/route.ts` checks cookie and origin and proxies to NestJS.
2. **NestJS access**: `services/api/src/collection/table-catalog.controller.ts` requires a global IT admin for list/classify/review. Batch input is validated. Python receives a short-lived single-use capability, not the IT user's token.
3. **NestJS collection**. `services/api/src/db/db.service.ts` reads SQL system catalogs, with up to 24 column and parameter names per object for the model. `services/api/src/collection/table-catalog.service.ts` matches the source signature, loads factory, division and role choices from JARVIS_DB, and records the batch start in `audit_log`.
4. **Python / OpenJarvis**: `services/openjarvis/main.py` wires `collectors/table_catalog.py`. Python exchanges the capability for the metadata and sends it to the configured **loopback** Ollama endpoint. It logs the same run ID at model start, completion, or failure, with no prompt, credential, or source values.
5. **NestJS validation and save**. The API requires one result per object and validates each proposed ID. A malformed batch saves nothing. A successful batch saves drafts and its completion event in one transaction in JARVIS_DB. A later run skips saved drafts. If the browser disconnects, refresh and resume the unclassified list.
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

