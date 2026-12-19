@echo off
cd /d "%~dp0"
python chartview.py --market us --port 8766 --no-fetch --restart %*
if errorlevel 1 pause
