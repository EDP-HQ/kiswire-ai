USE JARVIS_DB;
GO

UPDATE dbo.divisions
SET ui_port = 4099
WHERE code = N'IT' AND (ui_port IS NULL OR ui_port <> 4099);
