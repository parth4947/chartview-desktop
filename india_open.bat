@echo off
cd /d "%~dp0"
python chartview.py --no-fetch %*
pause
