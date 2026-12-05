USE JARVIS_DB;
GO

UPDATE dbo.divisions
SET name = N'EDP'
WHERE code = N'IT' AND name = N'Information Technology';
