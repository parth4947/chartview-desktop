CHARTVIEW v15

A first pass through Radar
  Start in Charts as usual. Select Radar, then Load screen and HA coils
  near pivot. You can edit all five starter screens in Filters.
  Use Up / Down to inspect stocks, Enter to see the selected stock in
  Focus, or Open charts to review the ordered results as a grid. The
  original chart filters still apply. Back to Radar returns to your screen.
  B opens Replay. K records an observation in Journal. Both shortcuts also
  work on the stock under the mouse in Charts. The book icon opens a note.

Radar
  Each row is one stock. The label identifies the qualifying setup nearest
  its pivot by absolute percentage distance. The + count includes other
  active setups. The inspector lists all matches. Dismissed setups are
  excluded. Sorting by Pivot % uses absolute distance. Signed distance is
  real close / pivot - 1, expressed as a percentage.
  Near pivot requires a forming setup with a pivot at or above the close
  within one daily ADR(20). To pivot shows (pivot / close - 1) * 100 / ADR%.
  Breakouts use the existing scanner stage. Overlap requires at least two
  active setups on a stock. Changes shows new matches and changed stages
  compared with the preceding saved market date. It excludes symbols with
  no comparable bar on either date. Exited setups are omitted.
  The matrix runs D, W, M, Q from left to right. Top is the sign of haDelta,
  bottom is the sign of RSI(5) - RSI(14) on real closes. Grey is zero or
  unavailable. An asterisk marks a forming bar. Closed bars uses completed
  readings for these two signals and their filters. Price, chart preview
  and setup detectors keep their own normal bar rules.
  Filters combines HA, RSI, 12M RS, 1M rank change, ADR, tightness, stage,
  and any/all of the selected patterns. The daily turn requires a daily
  spread cross above zero with a positive weekly spread. RS ranks are
  computed across the universe before scope filtering. Unreviewed uses the
  same daily progress marks as Charts. Save screen stores the rules and
  order in this browser by market. Reset restores the full-universe view.
  + Watchlist saves the filtered results as a new permanent list. Export
  TXT downloads those results in TradingView order. An alert under the
  preview uses a fixed one-time daily close crossing above that pivot.
  Use the checkboxes or Space to select up to six stocks, including across
  scopes. Compare rebases real closes at the first shared date. The periods
  use 21, 63, 126 and 252 shared intervals where available. Drawdown uses
  the highest preceding close in that window. Relative change is in
  percentage points vs the stored market index or equal-weight fallback.

Replay
  By default, Replay starts 63 sessions back when available. Use a date,
  slider, Play or Left / Right with steps of 1, 5 or 21 sessions. A holiday
  resolves to the preceding available day. Each step reads the entire
  stored history through that date before computing D/W/M/Q and setups.
  The blue line is EMA 20. Switch between real and HA candles. Choose RSI
  spread, haDelta with SMA 3 or price only. Anchor starts an OHLC4 VWAP
  weighted by daily volume and measures real-close change from the chosen
  session. This anchor disappears on exit and leaves drawings untouched.
  Replay uses today's stored price history, which can reflect corrections
  and corporate actions. It cannot recreate a historical universe or RS
  rank. The Replay view shows a stock's scanner hits before dismissals.

Journal
  Save a dated observation with Watching, Priority, Passed or Archived status.
  You can edit the note and status later. The initial price and setup snapshot
  stay fixed. Each stock can have one entry per session. Active combines
  Watching and Priority. Use the source selector to separate live reviews
  from retrospective Replay observations. Export all CSV includes all rows.
  Subsequent 5, 10 and 20 session returns use the original session's real
  close as the base, with both ends from the current adjusted price series.
  High, low and latest cover all sessions after the recorded date. Median
  and positive counts use only rows with enough data for that horizon.
  These describe the selected observations, without simulated executions.

Local files
  v15/workspace/india.sqlite and us.sqlite hold local journal entries and
  up to 60 market-date snapshots. Opening or syncing the same date updates
  that date. Preserve this folder when moving v15. The shared v14 backup
  routine does not upload the v15 workspace. Use CSV for a portable record.
  Saved screens and Compare selections are local to the current browser.
  v15/.cache is disposable. Removing it does not delete the Journal.

Open the existing database
  Close the previous Chartview server for that market first.
  India    india_open.bat    http://127.0.0.1:8765
  US       us_open.bat       http://127.0.0.1:8766
  The *_open.bat launchers skip downloads and backups.
  Use *_run.bat or Sync EOD when you want to update prices.
  This folder uses the same data, input, optional backup configuration and
  local Lightweight Charts v5 library as v14. Keep it beside that folder.
  Opening the app can refresh caches and alert state. Changes you make to
  flags, lists, alerts, drawings and dismissed setups are shared across versions.
  v15 imports your browser settings from v14 or v13 on first use, then saves separately.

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
  When Sync EOD recalculates a symbol, v15 saves the chart in its own .cache
  folder for future sessions. A missing chart is built on first view.
  India and US have separate chart caches. You can remove .cache with v15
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
  v15 shares the v13_5 metrics and index cache format with v13_7. If the
  current cache is older, the first open rebuilds it from local prices.
  Python dependencies are listed in requirements.txt.

