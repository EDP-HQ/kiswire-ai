USE JARVIS_DB;
SET XACT_ABORT ON;

IF COL_LENGTH(N'dbo.factories', N'sign_in_group_id') IS NULL
BEGIN TRY
    BEGIN TRANSACTION;
    ALTER TABLE dbo.factories ADD sign_in_group_id NVARCHAR(2) NULL;

    EXEC sys.sp_executesql N'
        ALTER TABLE dbo.factories ADD CONSTRAINT CK_factories_sign_in_group
        CHECK (sign_in_group_id IS NULL OR (
            DATALENGTH(sign_in_group_id) = 4
            AND sign_in_group_id COLLATE Latin1_General_BIN2 LIKE N''[0-9][0-9]''
        ));
        CREATE INDEX IX_factories_sign_in_group ON dbo.factories(sign_in_group_id);

        -- Prefer active rows and then explicit numeric codes when a legacy group overlaps.
        ;WITH candidates AS (
            SELECT id, CASE
                WHEN DATALENGTH(code) = 4 AND code COLLATE Latin1_General_BIN2 LIKE N''[0-9][0-9]'' THEN code
                WHEN code = N''KSB'' THEN N''40''
                WHEN code = N''KCSB'' THEN N''41''
                WHEN code = N''KNSB'' THEN N''42''
                WHEN code IN (N''RDSB'', N''SDSB'') THEN N''43''
                WHEN code IN (N''KCVL'', N''KVL'') THEN N''48''
            END AS group_id, is_active, code
            FROM dbo.factories
        ), ranked AS (
            SELECT id, group_id, ROW_NUMBER() OVER (
                PARTITION BY group_id
                ORDER BY is_active DESC, CASE WHEN code = group_id THEN 0 ELSE 1 END, id
            ) AS priority
            FROM candidates WHERE group_id IS NOT NULL
        )
        UPDATE factory SET sign_in_group_id = ranked.group_id
        FROM dbo.factories factory JOIN ranked ON ranked.id = factory.id
        WHERE ranked.priority = 1;
    ';
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    DECLARE @message NVARCHAR(2048);
    SET @message = ERROR_MESSAGE();
    RAISERROR(N'%s', 16, 1, @message);
END CATCH;
