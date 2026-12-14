@echo off
cd /d "%~dp0"
python chartview.py --market us --port 8766 %*
pause
