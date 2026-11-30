USE JARVIS_DB;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.workflow_versions', N'U') IS NULL
BEGIN
    RAISERROR(N'Install the JARVIS basic schema first.', 16, 1);
    RETURN;
END;

IF OBJECT_ID(N'dbo.ck_workflow_version_status', N'C') IS NOT NULL
    RETURN;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @previous_constraint SYSNAME;
    DECLARE @matching_constraints INT;
    DECLARE @drop_constraint NVARCHAR(300);

    SELECT @previous_constraint = MAX(name), @matching_constraints = COUNT(*)
    FROM sys.check_constraints
    WHERE parent_object_id = OBJECT_ID(N'dbo.workflow_versions')
      AND definition LIKE N'%[[]status]%'
      AND definition LIKE N'%''draft''%'
      AND definition LIKE N'%''approved''%'
      AND definition LIKE N'%''published''%'
      AND definition LIKE N'%''archived''%'
      AND definition LIKE N'%''rejected''%';

    IF @matching_constraints <> 1
        RAISERROR(N'Expected one workflow version status constraint.', 16, 1);

    SET @drop_constraint = N'ALTER TABLE dbo.workflow_versions DROP CONSTRAINT '
        + QUOTENAME(@previous_constraint);
    EXEC sp_executesql @drop_constraint;

    ALTER TABLE dbo.workflow_versions WITH CHECK
        ADD CONSTRAINT ck_workflow_version_status
        CHECK (status IN ('draft', 'pending_approval', 'approved', 'published', 'archived', 'rejected'));

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    DECLARE @message NVARCHAR(2048);
    SET @message = ERROR_MESSAGE();
    RAISERROR(N'%s', 16, 1, @message);
END CATCH;
