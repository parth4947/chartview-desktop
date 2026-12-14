CHARTVIEW v7  (local viewer for TradingView screener exports)

RUN
  Double-click run.bat       update data, build the page, start the local server, open the browser
  Double-click open.bat      same, but no download and no backup (uses the saved data)
  Keep the black window open while you work. Close it to stop.
  The page is at http://127.0.0.1:8765/  (US: http://127.0.0.1:8766/)
  If the page looks old, another Chartview window still holds the port. Close it and run again.

FOLDERS (all versions share them, one level above this folder)
  ..\input\    your TradingView export (the newest file is used)
  ..\data\     prices.sqlite, flags.json, watchlists.json, alerts.json, alert_log.json,
               symbol_overrides.csv, price_adjustments.csv   (not in git, backed up to Drive)
  US: ..\input_us\ and ..\data_us\ (same files, kept separate)

WHAT A NORMAL RUN DOES
  Downloads only the missing days in batches of 60 symbols (it prints Batch 1/5, 2/5 ...).
  Stocks in flags, watchlists and alerts are updated too, even when they are not in the input file.
  Removes bogus flat holiday candles that Yahoo sends (first run: whole history, later: last 45 days).
  Checks your alerts on finished daily bars. Builds the page. Backs up to Drive.

KEYS
  Left / Right, PageUp / PageDown  page     Home / End  first or last page
  D W M Q  timeframe       C or Up arrow  candles       H or Down arrow  Heiken Ashi
  1 2 3 4  EMA 10, 20, 50, 200       R  RSI spread pane     T  haDelta pane
  [ and ]  indicator pane height (all charts)               G  next grid (2x2, 3x2, 2x1, 1x1)
  V  next view: Export list, Flagged, Alerts, each watchlist  S  legend values on or off
  I  Inside Bar highlight    Y  52WH badge     X  flag or unflag the chart under the mouse
  A  set an alert on the chart under the mouse    /  find a symbol    Esc  close menus
  The forming candle (W, M, Q) is always shown. There is no toggle.

TOOLBAR
  Row 1: D W M Q, Cand / HA, Grid, EMA menu, RSI spread, haDelta, Indicator height,
         Sort, Filter, Inside Bar, status (data date, charts, flagged, filter result, alerts).
  Row 2: Export list / Flagged / Alerts, Watchlists, 52WH, Volume menu, Values, Prev / Next, search, Issues.

INDICATORS
  RSI spread = RSI(5) - RSI(14), Wilder RSI as in TradingView, ALWAYS on real closes (also on HA charts).
    Rail: D chart shows the weekly state, W chart the monthly state. M and Q have no rail.
  haDelta (Dan Valcu) = HA close - HA open, with SMA 3. ALWAYS on Heiken Ashi values (also on Cand charts).
    Blue fill: haDelta at or above its SMA. Red fill: below. Line colors: HD_LINE and HD_SMA in template.html
    (the last number of rgba() is the opacity).
  Volume menu: dry-up (grey, volume below 0.5 x SMA), climax (purple, bullish bar at 2 x SMA or more),
    SMA length 10, 20 or 50, and an optional SMA line.
  Inside Bar: high at or below the previous high and low at or above the previous low. Candles and HA each
    use their own bars. Past inside bars amber, the current one orange.
  Chart header: Chg (real close against the previous real close) and ADR% (daily, 20 days) follow the mouse.
    52WH badge: last close against the 52-week high, green within 5 percent.

FILTER (all checked rules must pass, on the last candle)
  Price above EMA (choose EMAs, timeframe, Close or HA close)    ADR% at least x (default 2.5, 20 days)
  Inside bar (timeframe, follows the chart type)
  RSI spread crossed above 0 (buy) or below 0 (sell): timeframe, running candle on or off, x candles ago
  haDelta crossed above its SMA 3 and/or above 0: timeframe, x candles ago (0 = latest candle)

SORT
  Export order, Name A to Z / Z to A, change today, 1 week, 1 month, 3 months, 6 months, 1 year,
  52WH closest first, ADR% high to low.

FLAGS, WATCHLISTS, ALERTS (permanent: a new input file never removes them)
  Flag icon: click = default color at once. Click a flagged stock, Shift+click or right-click = palette.
    The color you pick becomes the new default.
  Bookmark icon: tick one or more watchlists, or make a new one. You can also add stocks by hand in
    data\watchlists.json (close Chartview first): {"lists":[{"name":"Banks","symbols":["NSE:HDFCBANK"]}]}
    Every symbol needs its exchange prefix in capitals.
  Bell icon (or key A): alert types
    RSI spread crosses above or below 0 (D, W, M; W and M can count the running candle)
    haDelta crosses above or below its SMA 3, or above or below 0
    Close above or below a price level
  Alerts are checked at every run, on finished daily bars. A cross while Chartview was closed is still found.
  The Alerts view shows new triggers first. Mark all seen clears them.

PRICE ADJUSTMENTS (demergers, splits or bonuses that Yahoo did not adjust)
  A run lists suspects: one-day falls of 30 percent or more in the last 6 years, ready to copy:
    ----- copy from here -----
    NSE:RAYMOND,2025-05-14,0.336,fell 65%
    ----- to here -----
  Check the date on TradingView. No crash on TradingView: keep the line. Same crash: delete it.
  Paste the lines into data\price_adjustments.csv (Notepad is safest). Dates must be yyyy-mm-dd.
  If you use Excel, set the date column to yyyy-mm-dd before you save as CSV.
  Run open.bat. The suspects then show as notes. Prices before the date are multiplied by the factor.
  Check one stock:  python chartview.py --audit NSE:STLTECH   (RSI spread with and without adjustments)
  Optional for India only: "auto_adjust": true in config.json adjusts every suspect without asking.

MARKETS: INDIA AND US, KEPT SEPARATE
  India:  run.bat   data\  input\      port 8765
  US:     us.bat    data_us\ input_us\ port 8766  (tab title: Chartview US). Also us_open.bat, us_backup.bat.
  First run of us.bat makes input_us and stops. Put the US export there and run again.
  US symbols: NASDAQ, NYSE, AMEX, NYSEARCA, ARCA, BATS, CBOE use the plain ticker (BRK.B becomes BRK-B).
  Other exchanges: a line in symbol_overrides.csv (TradingView symbol, Yahoo symbol).
  US stocks often fall 30 percent or more on news, so check every US suspect on TradingView.

BACKUP TO GOOGLE DRIVE
  config.json in the repo folder:  "backup_dir": "G:/My Drive/ChartviewBackup", "backup_keep": 5
  Every run.bat run saves a compressed copy of the database (newest 5 kept), plus flags, watchlists,
  alerts, the alert log, symbol_overrides.csv and price_adjustments.csv. Flag, watchlist and alert changes
  are copied at once. The US backup goes to the subfolder us.
  Restore on a new PC:  python chartview.py --restore   (only when data\prices.sqlite does not exist yet)
  The live database stays on your PC. Google Drive only holds copies.

OPTIONS
  --no-fetch  --full  --input FILE  --workers N  --no-serve  --no-open  --port N
  --backup  --restore  --backup-dir PATH  --market us  --audit SYMBOL
