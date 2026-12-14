@echo off
cd /d "%~dp0"
python chartview.py --backup %*
pause
