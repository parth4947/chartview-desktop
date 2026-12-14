CHARTVIEW v2  (local viewer for TradingView screener exports)

RUN
  Double-click run.bat       update data, build the page, start the local server, open the browser
  Double-click open.bat      same, but no download (uses the saved data)
  Keep the black window open while you work. Close it to stop.
  The page is at http://127.0.0.1:8765/

FOLDERS (all versions share data and input, one level above this folder)
  ..\input\   put your TradingView export here (newest file is used)
  ..\data\    prices.sqlite, flags.json, symbol_overrides.csv  (not in git, back it up with backup.bat)

KEYS
  Left / Right arrow  page      Home / End  first or last page     D W M  timeframe     C  candles    H  Heiken Ashi
  1 2 3 4  EMA 10, 20, 50, 200       R  RSI spread pane on or off      G  next grid (2x2, 3x2, 2x3)
  F  forming candle on or off        V  Export list or Flagged         /  find a symbol

EMA COLORS  10 black, 20 blue, 50 red, 200 green. Each EMA uses the candles of the chosen timeframe.

RSI SPREAD (from your Pine script "RSI Spread")
  Spread = RSI(5) - RSI(14), Wilder RSI as in TradingView. Line is green above zero and red below.
  It is ALWAYS calculated from the real closes, also when Heiken Ashi is shown.
  Rail under the line (higher timeframe, RSI 5 and 14 on that timeframe, like request.security with lookahead on):
    D chart: weekly spread state.   W chart: monthly spread state.   M chart: no rail.
  Teal = above zero. Red = at or below zero. Grey = not enough history.
  Every day takes the state of its week (or every week the state of its month), as your script does on history.

BACKUP TO GOOGLE DRIVE
  1. Make a folder in Google Drive, for example  G:\My Drive\ChartviewBackup
  2. In the repo folder (one level above this one) copy config.example.json to config.json and set backup_dir.
     Use forward slashes:  "backup_dir": "G:/My Drive/ChartviewBackup"
  3. Every run of run.bat now saves a compressed copy of the price database. Each flag change is copied at once.
     backup.bat makes a backup on demand. The newest 5 database copies are kept (backup_keep in config.json).
  Restore on a new PC:  python chartview.py --restore   (only when data\prices.sqlite does not exist yet)
  The live database stays on your PC. Google Drive only holds the copies.

OPTIONS
  --no-fetch  --full  --input FILE  --workers 2  --no-serve  --port N  --backup  --restore  --backup-dir PATH
