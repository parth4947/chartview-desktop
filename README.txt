CHARTVIEW v11.1  (local viewer for TradingView screener exports)

RUN (one set of bat files per market)
  India:  india_run.bat      update data, build the page, back up, start the local server, open the browser
          india_open.bat     same, but no download and no backup (uses the saved data)
          india_backup.bat   back up the data to Drive now
  US:     us_run.bat, us_open.bat, us_backup.bat   (the same for the US data set)
  Keep the black window open while you work. Close it to stop.
  The page is at http://127.0.0.1:8765/  (US: http://127.0.0.1:8766/)
  If the page looks old, another Chartview window still holds the port. Close it and run again.
  Old tabs are safe: a tab from an earlier run cannot overwrite your flags, watchlists, alerts or pivots. When you
  change something there, it reloads the saved data and asks you to repeat the change.

FOLDERS (all versions share them, one level above this folder)
  ..\input\        your TradingView export (the newest file is used)
  ..\data\         prices.sqlite, flags.json, watchlists.json, alerts.json, alert_log.json, pivots.json,
                   symbol_overrides.csv, price_adjustments.csv   (not in git, backed up to Drive)
  ..\data\lists\   list files: each one becomes a watchlist. "IDX ..." files become indices (see INDICES)
  US: ..\input_us\ and ..\data_us\ (same files, kept separate, also data_us\lists\)

WHAT A NORMAL RUN DOES
  Reads the list files in data\lists and updates their watchlists.
  Downloads only the missing days in batches of 60 symbols (it prints Batch 1/5, 2/5 ...).
  Split check: if Yahoo changed older closes (split or bonus), that stock's history is downloaded again.
    Once a week the check compares the last 120 days, because Yahoo sometimes adjusts a split weeks late.
  Stocks in flags, watchlists (also index members), alerts and pivots are updated in every normal run.
  Removes bogus flat holiday candles that Yahoo sends (first run: whole history, later: last 45 days).
    A new stock, or one whose history was downloaded again, is cleaned over its whole history.
  Builds the indices, updates the pivot levels, checks your alerts on finished daily bars, builds the page, backs up.

KEYS
  Left / Right, PageUp / PageDown  page     Home / End  first or last page
  D W M Q  timeframe       C  candles       H  Heiken Ashi       L  line chart (real closes)
  Down arrow: Cand -> HA -> Line -> Cand     Up arrow: Line -> HA -> Cand -> Line   (a circle, both ways)
  1 2 3 4  EMA 10, 20, 50, 200       R  RSI spread pane     T  haDelta pane
  [ and ]  indicator pane height (all charts)               G  next grid (2x2, 3x2, 2x1, 1x1)
  V  next view: Export list, Flagged, Alerts, Indices, Industries, each watchlist     S  legend values on or off
  I  Inside Bar highlight    Y  52WH badge     X  flag or unflag the chart under the mouse
  A  set an alert on the chart under the mouse    P  pivot line or AVWAP at the bar under the mouse (also Alt+click a bar)
  F  Focus view of the chart under the mouse (also double-click a chart). F, Esc or double-click again: back to the grid
  /  find a symbol    Esc  close menus
  The forming candle (W, M, Q) is always shown. There is no toggle.

TOOLBAR
  Row 1: D W M Q, Cand / HA / Line, Grid, EMA menu, RSI spread, haDelta, Indicator height,
         Sort, Filter, Inside Bar, AVWAP, status (data date, charts, flagged, filter result, alerts).
  Row 2: Export list / Flagged / Alerts, Indices / Industries, Watchlists, 52WH, ATH line, Volume menu, Values, Focus, Prev / Next, search, Issues.

INDICATORS
  RSI spread = RSI(5) - RSI(14), Wilder RSI as in TradingView, ALWAYS on real closes (also on HA charts).
    Rail: D chart shows the weekly state, W chart the monthly state. M and Q have no rail.
  haDelta (Dan Valcu) = HA close - HA open, with SMA 3. ALWAYS on Heiken Ashi values (also on Cand charts).
    Shown with 2 decimals. Blue fill: haDelta at or above its SMA. Red fill: below.
    Zero line: green while haDelta is above 0, red at or below 0. Width: HD_ZERO_W in template.html.
    Line colors: HD_LINE and HD_SMA in template.html (the last number of rgba() is the opacity).
  Volume menu: dry-up (grey, volume below 0.5 x SMA), climax (purple, bullish bar at 2 x SMA or more),
    SMA length 10, 20 or 50, and an optional SMA line.
  Inside Bar: high at or below the previous high and low at or above the previous low. Candles and HA each
    use their own bars. Up inside bars blue, down inside bars amber. The current one is darker. A Line chart shows no inside bar colors.
  Chart header: Chg (real close against the previous real close) and ADR% (daily, 20 days) follow the mouse.
    52WH badge: last close against the 52-week high, green within 5 percent.
    Hold the mouse on ADR to see the tightness ratio of that candle.
  A W, M or Q candle counts as finished after the last weekday (Monday to Friday) of its period.

TIGHTNESS: ADR(5) / ADR(20)
  ADR(n) = 100 * (SMA(daily high / daily low, n) - 1). The ratio compares the last 5 days with the last 20 days.
    1.0 = normal. 0.6 = the last week moved 60 percent of the month's average day. Below 1 = ranges contracting.
  It does not predict the direction. It shows where a stop below the tight area is cheap (better reward to risk).
  Sort: "Tight: ADR5/ADR20 low to high" (tightest first). Filter: "Tight: ADR(5)/ADR(20) at most 0.6".
  Best combined with "ADR% at least 2.5": a normally lively stock that has gone quiet.

PIVOT LINES
  Point at a bar (any timeframe) and press P, or Alt+click the bar. A menu opens:
    "Pivot only"                          a dashed line at the REAL close of that bar (also in HA mode)
    "Pivot + alert: daily close above"    the line plus a price alert, daily close above the level
  The line starts at that bar and runs to the right edge. It is orange (long dashes, 2 px) while the last daily close is
  at or below it, green when above. No label.
  Colors, width and style: PV_WAIT, PV_UP, PV_WIDTH, PV_STYLE in template.html (search for "LINE STYLE").
  On W, M and Q the level is the last daily close of that period. A pivot on a forming W, M or Q candle follows
  its close until the candle ends: set it on a finished candle for a fixed level. Up to 3 pivots per stock. P (or Alt+click) on the same bar again: remove (its alert goes too).
  The menu lists the pivots of the stock, each with an x to remove it.
  The level is recomputed from the data at every run, so a later price adjustment moves the line and its alert.

INDICES (equal weight, standard or custom)
  An index is a list file named "IDX <name>" in data\lists, for example  IDX Nifty IT.csv  or  IDX Cables.txt
  1. Get the members.
     Standard NSE index: niftyindices.com, open the index, download the constituents CSV (it has a Symbol column).
     Custom theme (Cables, Jewellery, Cement ...): a TradingView screener filtered by industry, exported, or a
     text file with one symbol per line (NSE:POLYCAB or POLYCAB; no prefix means NSE).
  2. Rename the file to "IDX <name>.csv" (or .txt, .xlsx) and put it in data\lists (US: data_us\lists).
  3. Run india_run.bat. The console prints "Lists from ..." and "Indices: ...". The first run downloads the full
     history of new members once. An index needs at least 3 members with data.
  4. Click "Indices" (row 2) or press V. One chart per index: HA, Cand or Line, D W M Q, EMAs, RSI spread, haDelta,
     pivots and alerts all work. The badge "8/12 >10W" = members whose last close is above their 10-week EMA.
  5. Sort the indices: 1 week, 1 month or 3 month % (sort menu).
  6. Click an index name to open its members. Sort them (1M %, tightness, 52WH ...), flag the best, set pivots.
     The Indices button brings you back.
  How the index is built: index close today = yesterday's close x (1 + average daily return of the members).
    Every member counts equally. Closes are exact, wicks are approximate. One-day moves of 30 percent or more
    (unadjusted corporate actions) are left out. The index starts when half of its members trade.
  The file is the master: the list follows the file at every run. Edit the file, not the list.
    NSE rebalances its indices in March and September: download the new file then.
  The index history uses TODAY's members, so the far past looks better than the real index was. Trust recent months.

PRICE ADJUSTMENTS, FILTER, SORT, FLAGS, WATCHLISTS, ALERTS
  As in v8 (see below).

FILTER (all checked rules must pass, on the last candle. One line per rule, active rules are highlighted)
  Price above EMA (choose EMAs, timeframe, Close or HA close)    ADR% at least x (default 2.5, 20 days)
  EMAs stacked: the ticked EMAs in order on a timeframe, "short above long" (10, 20, 200 ticked: EMA 10 > EMA 20 > EMA 200)
    or "short below long". Tick 2 or more.
  All-time high (ATH = highest real daily high of the stored history, about 30 years of Yahoo data):
    -35% to 0 ... -5% to 0          last close at most x percent below the ATH
    0 to +5%, 0 to +10% above old ATH   old ATH = highest high before the latest candle of the chosen timeframe:
                                    the stock broke out above it and is not more than 5 or 10 percent extended
    New ATH on the latest candle    the latest candle (chosen timeframe) made a new all-time high
    While the ATH rule is on, every chart header shows the value ("ATH -3.2%" or "old ATH +2.1%").
  52-week high: last close at most x percent below the 52-week high (-35% to 0 ... -5% to 0). While the rule is on,
    the 52WH badge shows in every chart header, also with the 52WH button off.
  Tight: ADR(5)/ADR(20) at most x (daily, default 0.6)
  Inside bar (Heiken Ashi or Candles, timeframe), exactly x candles ago (0 = latest candle). The chart type does not change it.
  RSI spread is above 0 or at or below 0 (timeframe, running candle on or off): the state on the latest candle
  haDelta is above 0, at or below 0, above its SMA 3 or at or below it (timeframe): the state on the latest candle
  No rule depends on the chart type: Cand, HA and Line show the same stocks.
  RSI spread crossed above 0 (buy) or below 0 (sell): timeframe, running candle on or off, x candles ago
  haDelta crossed above its SMA 3, crossed above 0, or both: timeframe, x candles ago (0 = latest candle).
    With both boxes ticked, both crosses must happen on the same candle.

SORT
  Export order, Name A to Z / Z to A, change today, 1 week, 1 month, 3 months, 6 months, 1 year,
  52WH closest first, ATH closest first, ADR% high to low, Tight (ADR5/ADR20 low to high).

ATH LINE (button in row 2)
  Draws the all-time high on every chart, purple, no label. It is in view when the price is within 15 percent of it,
  so a chart near its ATH shows the line at once, on any timeframe. Color and width: ATH_COL, ATH_WIDTH in template.html.
  It needs no storage and no pivots.

FLAGS, WATCHLISTS, ALERTS (permanent: a new input file never removes them)
  Flag icon: click = default color at once. Click a flagged stock, Shift+click or right-click = palette.
    The color you pick becomes the new default.
  Bookmark icon: tick one or more watchlists, or make a new one. You can also add stocks by hand in
    data\watchlists.json (close Chartview first): {"lists":[{"name":"Banks","symbols":["NSE:HDFCBANK"]}]}
    Every symbol needs its exchange prefix in capitals. Or use a list file in data\lists.
  Bell icon (or key A): alert types (AVWAP alerts: P menu, see NEW IN v11.1)
    RSI spread crosses above or below 0 (D, W, M; W and M can count the running candle)
    haDelta crosses above or below its SMA 3, or above or below 0
    Close above or below a price level (also made by a pivot line)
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
  Run india_open.bat. Applied lines then show as notes under Issues.
  A line is applied only while the Yahoo prices still show the gap on that date. When Yahoo has adjusted the
    history itself (or the date is wrong), the line is NOT applied, and the run tells you to delete it.
  Check one stock:  python chartview.py --audit NSE:STLTECH   (RSI spread with and without adjustments)
  Optional for India only: "auto_adjust": true in config.json adjusts every suspect without asking.
  US: one-day falls of 30 percent or more are usually real news. They show as notes under Issues only.

MARKETS: INDIA AND US, KEPT SEPARATE
  India:  india_run.bat   data\     input\      port 8765
  US:     us_run.bat      data_us\  input_us\   port 8766  (tab title: Chartview US). Also us_open.bat, us_backup.bat.
  US symbols: NASDAQ, NYSE, AMEX, NYSEARCA, ARCA, BATS, CBOE use the plain ticker (BRK.B becomes BRK-B).
  Other exchanges: a line in data_us\symbol_overrides.csv (TradingView symbol, Yahoo symbol).

BACKUP TO GOOGLE DRIVE
  config.json in the repo folder:  "backup_dir": "G:/My Drive/ChartviewBackup", "backup_keep": 5
  Every run bat saves a compressed copy of the database (newest 5 kept), plus flags, watchlists, alerts,
  pivots, the alert log, symbol_overrides.csv and price_adjustments.csv. Flag, watchlist, alert and pivot changes
  are copied at once. The US backup goes to the subfolder us. The list files in data\lists are not backed up:
  keep your own copies of custom list files.
  Restore on a new PC:  python chartview.py --restore   (only when data\prices.sqlite does not exist yet)

OPTIONS
  --no-fetch  --full  --input FILE  --workers N  --no-serve  --no-open  --port N
  --backup  --restore  --backup-dir PATH  --market us  --audit SYMBOL

NEW IN v9
  Pivot lines: key P or Alt+click, with or without a "daily close above" alert. Saved in data\pivots.json.
  Tightness ratio ADR(5)/ADR(20): sort, filter, and the ADR tooltip.
  List files in data\lists become watchlists. "IDX ..." lists become equal-weight indices: Indices view,
    breadth badge, click an index name to open its members.
  Search finds index names in any letter case.

NEW IN v11.1
  AVWAP ALERTS: in the P menu, each AVWAP line has "D close above" and "W close above". The alert fires when the daily
    (or the finished weekly) close crosses above that AVWAP. Like all alerts: checked at every run on finished bars, listed
    under the bell and in the Alerts view. Removing the AVWAP removes its alerts. A close already above the line fires
    only after a new cross.
  MENUS FIT THE SCREEN: the watchlist menu (bookmark) and the other chart menus open above the icon on the lower charts,
    and scroll inside when the list is longer than the screen.

NEW IN v11 (the old v11 folder was replaced: this v11 holds AVWAP, industries and Focus view)
  AVWAP (anchored VWAP, as Brian Shannon uses it)
    P (or Alt+click) on a bar opens the pivot menu. Its AVWAP part:
      D chart:        "AVWAP from this day"
      W, M, Q chart:  "AVWAP from the peak day" (the day with the highest high of that candle) or "from the low day"
    Your routine: on M or W, anchor on the candle at the top of the fall ("peak day"). Then on D, check the anchor day.
      To move it, remove it (x in the menu) and set it again on the right D candle. Focus view (F) shows all four at once.
    Line = sum(price x volume) / sum(volume) over the days from the anchor day, price = (O+H+L+C)/4 of each day
      (AV_SRC in chartview.py: "ohlc4" or "hlc3"). Real prices, also on HA and Line charts.
    Computed from DAILY bars on every timeframe: a W, M or Q candle shows the value on its last day. So the level is the same
      on D, W, M and Q (TradingView's AVWAP on a weekly chart uses weekly bars and differs a little).
    Dark red, 3 px, value label on the price axis. Colors: AV_COL, AV_WIDTH in template.html ("AVWAP STYLE").
    Up to 3 per stock. Saved in data\avwaps.json, backed up like the pivots. AVWAP stocks are updated at every run.
    AVWAP button (row 1): all AVWAP lines on or off. The line stays in view when it is within 15 percent of the candles.
  INDUSTRIES (back from v10.2, which v11 did not have): equal-weight industry indices, built like the IDX indices.
    data\industries.xlsx (or .csv)   the TradingView list of industries: columns Industry and Symbol (more columns are ignored)
    data\industry_groups.csv         TradingView industry, short name. Industries with the same short name form one group.
    Row 2: the select "Indices / Industries" (it replaces the Indices button). Click an industry name on a chart: its member
    stocks. Choose "Industries" in the select to go back. The members are tracked at every run. Both files are backed up.
  REMOVED: the setup score of the first v11 (badge, key U, Setup button, sort, filter, breakout line). Focus view stays.

  FOCUS VIEW (key F, double-click a chart, or the Focus button in row 2)
    One stock on D, W, M and Q at once (2x2), each with its own candle count, EMAs, RSI spread rail, haDelta, pivots and alerts.
    Linked crosshair: the mouse on one chart marks the same moment on the other three. A coarser chart (W, M, Q) marks the candle
      that holds that day. A finer chart marks the last candle of that period. The Chg and ADR header values follow it.
    Left / Right (also Prev / Next, PageUp / PageDown, Home / End): previous or next stock of the current view, with its filter and sort.
      The page label shows "Stock 7 / 40".
    F, Esc, double-click or the Focus button: back to the grid, on the page of the stock you looked at.
    D, W, M or Q: back to the grid on that timeframe. A grid change (G) or a view change also leaves Focus.
    Chart type (Cand, HA, Line), EMAs, panes, flags, watchlists, alerts (A) and pivots (P, Alt+click) all work in Focus.
    A pivot set in Focus uses the timeframe of the chart you click.
    Order of the four charts: FOCUS_TF in template.html.

NEW IN v10.1
  Pivot lines: the level is the real CLOSE of the bar (was the high), and the line starts at that bar.
  Pivots set earlier (and their alerts) move to the close at the next run.

NEW IN v10
  Line chart (button Line, key L): a bold teal line through the REAL closes of each candle. Color and width:
    LN_COL, LN_WIDTH in template.html (search for "LINE CHART STYLE"). The price scale stays as on Cand, so a switch
    does not jump. EMAs, volume, RSI spread, haDelta, pivots, ATH line, filters and sort work as on the other types.
  Up and Down arrows cycle Cand, HA and Line. C, H and L choose a type directly.

NEW IN v9.1
  ATH filter (distance from ATH, breakout above the old ATH, new ATH) with the value in the chart header, sort "ATH: closest
  first", ATH line button, "EMAs stacked" filter, compact filter panel, pivot line style constants (now orange, 2 px).
