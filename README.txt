CHARTVIEW v4  (local viewer for TradingView screener exports)

RUN
  Double-click run.bat       update data, build the page, start the local server, open the browser
  Double-click open.bat      same, but no download (uses the saved data)
  Keep the black window open while you work. Close it to stop.
  The page is at http://127.0.0.1:8765/

FOLDERS (all versions share data and input, one level above this folder)
  ..\input\   put your TradingView export here (newest file is used)
  ..\data\    prices.sqlite, flags.json, watchlists.json, symbol_overrides.csv  (not in git, back it up with backup.bat)

KEYS
  Left / Right arrow  page      Home / End  first or last page     D W M Q  timeframe     C or Up arrow  candles    H or Down arrow  Heiken Ashi
  1 2 3 4  EMA 10, 20, 50, 200       R  RSI spread pane on or off      G  next grid (2x2, 3x2, 2x3)
  F  forming candle on or off        /  find a symbol
  V  next view: Export list, Flagged, then each of your watchlists
  S  legend values on or off         [ and ]  RSI pane smaller or bigger (all charts)

MARKETS (v4): INDIA AND US, KEPT SEPARATE
  India (no change):  run.bat       data\  input\            port 8765
  US:                 us.bat        data_us\  input_us\      port 8766   (tab title: Chartview US)
  Each market has its own prices, flags, watchlists and settings. Both can run at the same time.
  First run of us.bat: it makes input_us and stops. Put your US TradingView export there. Run us.bat again.
  Other files:  us_open.bat (no download), us_backup.bat (backup now).
  Backup: the same config.json. The US backup goes to a subfolder  us  inside your backup folder.
  Restore US only:  python chartview.py --market us --restore
  US symbols: NASDAQ, NYSE, AMEX, NYSEARCA, ARCA, BATS, CBOE use the plain ticker (BRK.B becomes BRK-B).
  Other exchanges: add a line in symbol_overrides.csv (TradingView symbol, Yahoo symbol).

FLAGS AND WATCHLISTS (permanent: a new input file never removes them)
  Flags (colored)
    Click the flag icon of a stock: it gets the default color at once (quick flag).
    Click the flag of a flagged stock: a palette opens (change color or Clear). Right-click or Shift+click always opens it.
    The color you pick in the palette becomes the new default. A flag stays until you press Clear.
    View "Flagged" shows all flagged stocks, also those that are not in today's input file.
  Custom watchlists (no color needed)
    Click the bookmark icon of a stock: tick one or more lists, or make a new list with this stock.
    The "Watchlists" selector in the toolbar opens a list as a chart grid. Rename, Delete list and Export watchlist appear next to it.
    A list stays until you delete it. Deleting a list never deletes the stocks or their flags.
  Stocks that are only in a flag or a list are still updated with new prices at every run.bat run.
  Files: data\flags.json and data\watchlists.json (the Drive backup copies both).

LEGEND AND RSI HEIGHT
  Values button (key S): hides O, H, L, C, change, EMA and RSI values in all charts. Last price and change stay.
  Hover on a candle shows OHLC and Chg. Chg is the change of the REAL close against the previous candle (also in Heiken Ashi mode).
  RSI height slider (keys [ and ]): one height for the RSI pane in all charts. You can still drag a single chart,
  and the next slider move sets all charts to the same height again.
  Rail thickness: RAIL_TOP in template.html (0.93 = thin; 0.95 = thinner).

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
  3. Every run of run.bat now saves a compressed copy of the price database. Each flag or watchlist change is copied at once.
     backup.bat makes a backup on demand. The newest 5 database copies are kept (backup_keep in config.json).
  Restore on a new PC:  python chartview.py --restore   (only when data\prices.sqlite does not exist yet; flags and watchlists come back too)
  The live database stays on your PC. Google Drive only holds the copies.

OPTIONS
  --no-fetch  --full  --input FILE  --workers 2  --no-serve  --port N  --backup  --restore  --backup-dir PATH
