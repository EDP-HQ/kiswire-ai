IT "collection request": modify/add/delete data in the 5 factory DBs.
Flow: request -> approval (division approver + IT) -> execute via NestJS (parameterised / allow-listed
statements, never raw free text) -> audit_log. Read-only views from other SQL Servers use a read-only account.
