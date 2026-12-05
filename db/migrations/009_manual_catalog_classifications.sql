USE JARVIS_DB;
GO

ALTER TABLE dbo.it_catalog_classifications ALTER COLUMN draft NVARCHAR(MAX) NULL;
