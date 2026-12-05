@echo off
echo API
curl.exe -sS -f --max-time 5 http://127.0.0.1:9000/health
echo.
echo Web
curl.exe -sS -f -o NUL -w "HTTP %%{http_code}\n" --max-time 10 http://127.0.0.1:4000/
echo.
echo Logs in "%~dp0logs\windows"
pause
