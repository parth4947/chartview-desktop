CHARTVIEW v16_2

  Shift+A or the bell opens the alert log with read and unread events.
  History shows the selected stock. Triggers use EOD checks, not live ticks.
  The log keeps unread entries and up to 400 read events.
  Shift+I opens stock memberships. Setups has sortable sector, industry
  and group fields. Use Columns for 1W%, 1M% and notes. Radar offers
  optional memberships. Look in Display for overlay controls.

  Guarded historical price corrections include the Raymond demergers.
  The underlying shared prices remain intact. See HANDOFF.md for limits.
  Open learning/Chartview.html for the interactive product handbook.

  Close the previous server for that market. Use india_open.bat or
  us_open.bat from v16_2. Markets, Rotation and Strength work offline with
  the installed history. The open launchers skip downloads.

Follow a moving sector
  Open Markets and choose Major, Broad market, Sectors or Themes. My IDX
  and Industries keep your equal-weight series separate. Use the star on
  a series and Pinned to narrow a group. Search accepts names and tickers.
  Bars rank strongest on the left. Each series keeps its color across
  sessions and groups. Color by > Gain / loss restores green and red.
  Hover to isolate one bar. Click to lock it. Use Left / Right for single
  trading sessions, drag the slider or press Play. At the latest date,
  Play starts up to 60 sessions back. Click the locked bar again or press
  Esc to release. A star saves a favorite independently of the lock.
  Rank compares the visible series with prices at both endpoints. The
  arrow shows the rank change from the preceding rolling window. Dates,
  signed returns and the zero line show the direction. Performance uses
  real closes. A 10-session return compares the end close with the close
  10 sessions earlier. A non-trading date resolves to the prior session.
  Relative performance subtracts the Nifty 50 or S&P 500 return in
  percentage points. The side chart always shows the actual price path.
  Table sorts by name, close, selected window and standard intervals.
  Chart opens the local chart. The exchange ticker opens TradingView.
  View all lists the current constituents and flags missing prices.
  Local charts, Member RRG and Setups use the priced subset. Membership
  is a current snapshot, including when you move back in time. Historical
  constituent changes are not reconstructed.

Pockets of strength
  Choose Strength on Radar, Setups or a filtered stock grid. Click a
  sector or industry to inspect its matching stocks, then open or export
  the matches. You can also group by market memberships or custom IDX.
  Pass rate divides matches by the stocks screened in that group. Share
  of hits divides by all matches. The tick shows the overall pass rate.
  Membership can overlap. Min screened defaults to five for scopes over
  150 stocks. Lower it to see smaller groups. The footer reports coverage.
  Sector names come from Nifty constituent files or the Nasdaq screener.
  Industry names use local lists first. Infer gaps is optional. It assigns
  a missing sector only with at least three classified industry peers
  and at least 60 percent agreement. It does not change your data.
  The Radar inspector shows Active setups below the chart and alert
  controls. Momentum readings remain available to filters and charts.

Market data and maintenance
  The bundled market library has 36 Indian indices, seven US indices,
  eleven US sector ETFs and eleven thematic ETFs. ETF returns are fund
  returns. AIQ covers AI and big data, BKCH holds blockchain companies,
  DRAM tracks memory companies, and SOX is the semiconductor index.
  BKCH does not chart cryptocurrency spot prices.
  India uses NSE daily index reports and Nifty Indices constituent files.
  US history uses Yahoo Finance OHLC for the listed index or fund. The
  TradingView links identify the corresponding instrument. Feeds, close
  conventions and adjustments can differ from TradingView.
  US members use public S&P lists, Nasdaq files and fund holdings. Dow
  membership uses DIA, Russell 2000 uses IWM and the Nasdaq Composite
  uses classified Nasdaq listings as proxies. Other exchanges and
  unpriced names can appear in View all without a local chart.
  Sync EOD updates stock and market prices. Check the price end dates
  after sync. The initial index histories end on 11 Dec 2026, and local
  US stocks initially end on 11 Dec. To refresh memberships close the
  app, run india_members.bat or us_members.bat, then reopen it. These
  scripts only update membership and classification files. Add missing
  listings to a tracked list and sync to request their price history.
  The v16_2/markets folder stores the market library and 416 supplemental
  US price histories. Retain it with your workspace. US RS rankings use
  all stored, priced stocks before filtering, including the supplemental
  names. The full-universe scan still uses the chosen export. Journals
  were copied from v15 and now evolve independently in each version.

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
  v16_2/workspace/india.sqlite and us.sqlite hold local journal entries and
  up to 60 market-date snapshots. Opening or syncing the same date updates
  that date. Preserve this folder when moving v16_2. The shared v14 backup
  routine does not upload the v16_2 workspace. Use CSV for a portable record.
  Saved screens and Compare selections are local to the current browser.
  v16_2/.cache is disposable. Removing it does not delete the Journal.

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
  v16_2 imports your browser settings from v16, v15, v14 or v13 on first use, then saves separately.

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
  When Sync EOD recalculates a symbol, v16_2 saves the chart in its own .cache
  folder for future sessions. A missing chart is built on first view.
  India and US have separate chart caches. You can remove .cache with v16_2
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
  v16_2 reads the shared stock price database. If the
  current cache is older, the first open rebuilds it from local prices.
  Python dependencies are listed in requirements.txt.

