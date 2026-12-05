USE JARVIS_DB;
GO

DELETE FROM dbo.divisions
WHERE is_active = 0
  AND code IN (N'PROCUREMENT', N'GA', N'RND', N'LOGISTICS');
