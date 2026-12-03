USE JARVIS_DB;
GO

IF OBJECT_ID(N'dbo.it_catalog_classifications', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.it_catalog_classifications (
        object_key CHAR(64) NOT NULL PRIMARY KEY,
        draft_run_id CHAR(36) NOT NULL,
        draft NVARCHAR(MAX) NOT NULL,
        reviewed NVARCHAR(MAX) NULL,
        version INT NOT NULL DEFAULT 1,
        updated_by INT NOT NULL REFERENCES dbo.users(id),
        updated_at DATETIME NOT NULL DEFAULT GETUTCDATE()
    );
END;
