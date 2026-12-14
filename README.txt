CHARTVIEW v14

Open the existing database
  Close the previous Chartview server for that market first.
  India    india_open.bat    http://127.0.0.1:8765
  US       us_open.bat       http://127.0.0.1:8766
  The *_open.bat launchers skip downloads and backups.
  Use *_run.bat or Sync EOD when you want to update prices.
  This folder uses the same data, input, optional backup configuration and
  local Lightweight Charts v5 library as v13. Keep it beside that folder.
  Opening the app can refresh caches and alert state. Changes you make to
  flags, lists, alerts, drawings and dismissed setups are shared across versions.
  v14 imports your browser settings from v13 on first use, then saves separately.

Daily review
  Space     Mark visible symbols reviewed and go to the next unchecked symbol.
  N         Find the first unchecked symbol in the current list and order.
  U         Undo the last review action in this tab.
  J         Go to a page, or a stock number while in Focus.
  Z         Maximize the chart area. Z or Esc restores the toolbars.
  ?         Show the shortcut guide.
  Use the arrow beside Review to see progress or clear marks for this view.
  Marks follow the symbol across lists, filters and timeframes in this browser,
  per market and data date. They reset on the next data date. Paging alone
  never marks a stock. Marking a stock does not change its flag or watchlists.

Charts
  / finds a symbol in the current view. A blue outline identifies the match.
  D W M Q select timeframes. C H L choose candles, Heiken Ashi or line.
  Up / Down or backtick cycles chart type. G changes grid. V cycles views.
  Left / Right or PageUp / PageDown move. Home / End go to the extremes.
  F or double-click opens linked D/W/M/Q charts. F or Esc returns to the grid.
  X flags, A opens alerts and P or Alt+click opens pivots and AVWAP.
  1 to 4 toggle EMA 10/20/50/200. R toggles RSI spread and T toggles haDelta.
  [ and ] resize panes. I toggles inside bars, O pattern outlines, Y 52WH.
  Display contains RS, 52WH, ATH line, Values (S) and pane height.
  Real is the real close for the selected bar. HA marks synthetic OHLC.
  Hover RS for 3M and 1M change. Hover ADR for tightness. In narrow cells
  some labels collapse. Use a wider grid cell or Focus to see more detail.

Fast paging
  Left and Right load nearby grids in the direction you are moving. Holding
  a key skips requests for intermediate pages. Paging uses local prices only.
  When Sync EOD recalculates a symbol, v14 saves the chart in its own .cache
  folder for future sessions. A missing chart is built on first view.
  India and US have separate chart caches. You can remove .cache with v14
  closed if you manually edit or replace the price database. Your prices,
  drawings and watchlists live outside this folder.

From overview to charts
  Click an overview setup name or stage count to open that scanner.
  Export TXT creates a TradingView list of currently matched active results.
  Open charts carries the current search and table order into the grid.
  Existing grid filters still apply. Clear them in Filter for all results.
  That result order is temporary and resets on reload or data refresh.
  In rotation, Points only suppresses trails except for spotlighted items.
  Use Up / Down to spotlight, Left / Right to move through history and
  Space to play. In narrow ranking tables use ... for row actions.

HA Coil screens
  Setups includes the three HA Coil screens from v13_7 alongside the original ten.
  Weekly HA Coil       3-9 completed weeks after a run of at least 22%
  Monthly HA Coil      2-6 completed months after a run of at least 35%
  Quarterly HA Coil    2-4 completed quarters after a run of at least 45%
  The detector checks HA impulse and pause structure on full history. Real highs
  and lows set the box. Real daily closes determine the stage against its ceiling.
  Open charts or Chart opens the matching timeframe and keeps your chart type.
  H selects Heiken Ashi. O toggles the box. The setup note shows the pause,
  box depth, prior run and RSI spread sign when available.

Compatibility
  v14 shares the v13_5 metrics and index cache format with v13_7. If the
  current cache is older, the first open rebuilds it from local prices.
  Python dependencies are listed in requirements.txt.

