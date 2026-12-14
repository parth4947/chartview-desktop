@echo off
cd /d "%~dp0"
echo Refreshing component lists. Reopen Chartview after this finishes.
python market_sources.py --us
pause
