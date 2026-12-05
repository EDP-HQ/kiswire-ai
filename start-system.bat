@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-system.ps1"
exit /b %errorlevel%
