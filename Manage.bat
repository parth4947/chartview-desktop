@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" set "PATH=%CD%\.venv\Scripts;%PATH%"
echo 1. Restart both markets from cache
echo 2. Refresh India memberships
echo 3. Refresh US index memberships
echo 4. Back up India
echo 5. Back up US
echo 6. Exit
choice /c 123456 /n /m "Choose 1-6: "
set "task=%errorlevel%"
if "%task%"=="6" exit /b
if "%task%"=="1" (
    call Chartview.bat --restart
    exit /b
)
if "%task%"=="2" python market_sources.py
if "%task%"=="3" python market_sources.py --us
if "%task%"=="4" python chartview.py --backup
if "%task%"=="5" python chartview.py --market us --backup
pause
