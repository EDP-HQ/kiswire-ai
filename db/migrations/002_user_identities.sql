USE JARVIS_DB;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.ksb_user_identities', N'U') IS NOT NULL
BEGIN
    IF OBJECT_ID(N'dbo.user_identities', N'U') IS NOT NULL
    BEGIN
        RAISERROR(N'Both identity tables exist. Resolve the conflict before running this migration.', 16, 1);
        RETURN;
    END;

    EXEC sys.sp_rename N'dbo.ksb_user_identities', N'user_identities', N'OBJECT';
END
ELSE IF OBJECT_ID(N'dbo.user_identities', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.user_identities
    (
        identity_key BINARY(32) NOT NULL PRIMARY KEY,
        jarvis_user_id INT NOT NULL UNIQUE REFERENCES dbo.users(id),
        group_id NVARCHAR(2) NOT NULL,
        user_id NVARCHAR(20) NOT NULL
    );
END;
