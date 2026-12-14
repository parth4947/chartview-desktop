@echo off
cd /d "%~dp0"
python chartview.py --market us --backup %*
pause
