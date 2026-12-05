USE JARVIS_DB;
GO

IF OBJECT_ID(N'dbo.it_database_assignments', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.it_database_assignments (
        id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        source_key CHAR(64) NOT NULL,
        database_name NVARCHAR(128) NOT NULL,
        factory_id INT NOT NULL,
        division_id INT NOT NULL,
        created_by INT NOT NULL REFERENCES dbo.users(id),
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_it_database_assignment UNIQUE (source_key, database_name, factory_id, division_id),
        CONSTRAINT FK_it_database_assignment_scope FOREIGN KEY (factory_id, division_id)
            REFERENCES dbo.factory_divisions(factory_id, division_id)
    );
END;
