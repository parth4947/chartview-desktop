@echo off
cd /d "%~dp0"
python chartview.py --no-fetch --restart %*
if errorlevel 1 pause
