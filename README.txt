CHARTVIEW v8  (local viewer for TradingView screener exports)

RUN (one set of bat files per market)
  India:  india_run.bat      update data, build the page, back up, start the local server, open the browser
          india_open.bat     same, but no download and no backup (uses the saved data)
          india_backup.bat   back up the data to Drive now
  US:     us_run.bat, us_open.bat, us_backup.bat   (the same for the US data set)
  Keep the black window open while you work. Close it to stop.
  The page is at http://127.0.0.1:8765/  (US: http://127.0.0.1:8766/)
  If the page looks old, another Chartview window still holds the port. Close it and run again.
  Old tabs are safe: a tab from an earlier run cannot overwrite your flags, watchlists or alerts. When you change
  something there, it reloads the saved data and asks you to repeat the change.

FOLDERS (all versions share them, one level above this folder)
  ..\input\    your TradingView export (the newest file is used)
  ..\data\     prices.sqlite, flags.json, watchlists.json, alerts.json, alert_log.json,
               symbol_overrides.csv, price_adjustments.csv   (not in git, backed up to Drive)
  US: ..\input_us\ and ..\data_us\ (same files, kept separate)

WHAT A NORMAL RUN DOES
  Downloads only the missing days in batches of 60 symbols (it prints Batch 1/5, 2/5 ...).
  Split check: if Yahoo changed older closes (split or bonus), that stock's history is downloaded again.
    Once a week the check compares the last 120 days, because Yahoo sometimes adjusts a split weeks late.
  Stocks in flags, watchlists and alerts are updated too, even when they are not in the input file.
  Removes bogus flat holiday candles that Yahoo sends (first run: whole history, later: last 45 days).
    A new stock, or one whose history was downloaded again, is cleaned over its whole history.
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
    Shown with 2 decimals. Blue fill: haDelta at or above its SMA. Red fill: below.
    Line colors: HD_LINE and HD_SMA in template.html (the last number of rgba() is the opacity).
  Volume menu: dry-up (grey, volume below 0.5 x SMA), climax (purple, bullish bar at 2 x SMA or more),
    SMA length 10, 20 or 50, and an optional SMA line.
  Inside Bar: high at or below the previous high and low at or above the previous low. Candles and HA each
    use their own bars. Past inside bars amber, the current one orange.
  Chart header: Chg (real close against the previous real close) and ADR% (daily, 20 days) follow the mouse.
    52WH badge: last close against the 52-week high, green within 5 percent.
  A W, M or Q candle counts as finished after the last weekday (Monday to Friday) of its period.
    Example: a month that ends on a Saturday is finished on that Saturday.

FILTER (all checked rules must pass, on the last candle)
  Price above EMA (choose EMAs, timeframe, Close or HA close)    ADR% at least x (default 2.5, 20 days)
  Inside bar (timeframe, follows the chart type)
  RSI spread crossed above 0 (buy) or below 0 (sell): timeframe, running candle on or off, x candles ago
  haDelta crossed above its SMA 3, crossed above 0, or both: timeframe, x candles ago (0 = latest candle).
    With both boxes ticked, both crosses must happen on the same candle.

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
    A week or month that ends early (exchange holiday) is checked when the next one starts.
  The Alerts view shows new triggers first. Mark all seen clears them.

PRICE ADJUSTMENTS (demergers, splits or bonuses that Yahoo did not adjust)
  An India run lists suspects: one-day falls of 30 percent or more in the last 6 years, ready to copy:
    ----- copy from here -----
    NSE:RAYMOND,2025-05-14,0.336,fell 65%
    ----- to here -----
  Check each date on TradingView:
    No crash on TradingView: keep the line as it is (prices before the date are multiplied by the factor).
    Same crash on TradingView: change the factor to 1, for example NSE:XYZ,2024-03-08,1
      Factor 1 marks the fall as real. It is not reported again.
  Paste the lines into data\price_adjustments.csv (Notepad is safest). Dates must be yyyy-mm-dd.
  If you use Excel, set the date column to yyyy-mm-dd before you save as CSV.
  Run india_open.bat. Applied lines then show as notes under Issues.
  A line is applied only while the Yahoo prices still show the gap on that date. When Yahoo has adjusted the
    history itself (or the date is wrong), the line is NOT applied, and the run tells you to delete it.
    Without this check, the line would adjust twice and leave a false jump up.
  Check one stock:  python chartview.py --audit NSE:STLTECH   (RSI spread with and without adjustments)
  Optional for India only: "auto_adjust": true in config.json adjusts every suspect without asking.
    Factor 1 lines are not adjusted.
  US: one-day falls of 30 percent or more are usually real news. They show as notes under Issues only,
    with no copy block. Add a line only if TradingView shows NO fall. Factor 1 hides a note.

MARKETS: INDIA AND US, KEPT SEPARATE
  India:  india_run.bat   data\     input\      port 8765
  US:     us_run.bat      data_us\  input_us\   port 8766  (tab title: Chartview US). Also us_open.bat, us_backup.bat.
  First run of us_run.bat makes input_us and stops. Put the US export there and run again.
  US symbols: NASDAQ, NYSE, AMEX, NYSEARCA, ARCA, BATS, CBOE use the plain ticker (BRK.B becomes BRK-B).
  Other exchanges: a line in data_us\symbol_overrides.csv (TradingView symbol, Yahoo symbol).

BACKUP TO GOOGLE DRIVE
  config.json in the repo folder:  "backup_dir": "G:/My Drive/ChartviewBackup", "backup_keep": 5
  Every run bat saves a compressed copy of the database (newest 5 kept), plus flags, watchlists,
  alerts, the alert log, symbol_overrides.csv and price_adjustments.csv. Flag, watchlist and alert changes
  are copied at once. The US backup goes to the subfolder us.
  Restore on a new PC:  python chartview.py --restore   (only when data\prices.sqlite does not exist yet)
  The live database stays on your PC. Google Drive only holds copies.

OPTIONS
  --no-fetch  --full  --input FILE  --workers N  --no-serve  --no-open  --port N
  --backup  --restore  --backup-dir PATH  --market us  --audit SYMBOL

NEW IN v8 (hardening, no new features)
  Alerts: a finished-bar W or M alert is no longer missed when its week or month ends early (holiday).
  Forming candle: a month that ends on a weekend counts as finished on that weekend (was: forming).
  Price adjustments: a line whose gap is gone is not applied (no double adjustment). Factor 1 = checked, real fall.
  US one-day falls are notes, not checks. The console copy block uses stored fields.
  Old tabs and quick repeated saves can no longer overwrite flags, watchlists or alerts.
  Holiday clean-up covers the whole history of new and re-downloaded stocks.
  Weekly deep split check (120 days). Faster build (about 25 percent). Faster backup (about 4.7 times).
  The US data set no longer falls back to the India symbol_overrides.csv in the version folder.
  haDelta values with 2 decimals. Bat file names in all messages.
