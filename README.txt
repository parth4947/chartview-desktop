CHARTVIEW v16_2

  Shift+A or the bell opens the alert log with read and unread events.
  History shows the selected stock. Triggers use EOD checks, not live ticks.
  The log keeps unread entries and up to 400 read events.
  Shift+I opens stock memberships. Setups has sortable sector, industry
  and group fields. Use Columns for 1W%, 1M% and notes. Radar offers
  optional memberships. Look in Display for overlay controls.

  Guarded historical price corrections include the Raymond demergers.
  Open Chartview.bat and use the India / US button beside the date.
  In Charts, select Watchlists and choose Import CSV / Excel to add names.
  Use Manage.bat for restarts, membership updates or manual backups.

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
  Sector names come from Nifty constituent files or TradingView for the US.
  Industry names use local lists first. Infer gaps is optional. It assigns
  a missing sector only with at least three classified industry peers
  and at least 60 percent agreement. It does not change your data.
  The Radar inspector shows Active setups below the chart and alert
  controls. Momentum readings remain available to filters and charts.

Market data and maintenance
  US themes, industries and sectors use screened common stocks and equal
  weights. US benchmark price series keep their official index basis.
  Orange names mark stocks from $500 million to under $1 billion.
  Run Sync EOD separately after the close of each market. Review the
  date and issue log. See README.md for thresholds, sources and coverage.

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
  Filters combines HA, RSI, 3M/12M/1M RS, 12M rank change, ADR, tightness, stage,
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

TradingView Link
  In Brave or Chrome, open Extensions, enable Developer mode and choose
  Load unpacked. Select the tradingview-link folder and refresh Chartview.
  Open Shortcuts to check the connection. Keep TradingView in the same
  browser profile. Click a stock name for TradingView, Shift-click for a
  background update or Alt-click to copy the ticker. Use Ctrl-click for
  a separate tab. Arrow keys, scrolling and mouse hover stay local.
  Matrix percentages and mini charts open local charts. In Tracker,
  click the return or RS to select a stock without changing TradingView.
  The link sends the current chart interval and type. Replay dates and
  drawings stay local. Without the extension, direct chart links may
  open another tab and may use TradingView's default chart style.

Charts and Tracker replay
  Grid and Focus replay open at the latest session every time. Pick a
  date or drag the slider back to start. The selection stays fixed.
  Markets > Tracker also opens Replay at the latest session. Shift +
  Left / Right steps by session. Play follows the selected stock as
  groups and stocks reorder. Replay uses current membership and filters.
  Today stays visible beside the selected period in both tables.
  The RS menu defaults to 3M (63 sessions) on opening. You can switch
  to weighted 12M or 1M (21 sessions). Tracker replay ranks stocks
  using prices through the displayed session within today's universe.
  Removed stocks may be missing, which can bias historical tests.
  Green fill in the stock name and RS cells marks RS 80 or higher for
  the selected period. Percentage columns keep their price colours.

Research replay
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
  workspace/india.sqlite and us.sqlite hold local journals and snapshots.
  Back up workspace separately. Browser settings stay with each market.
  Keep data, data_us and input for local prices, lists and India exports.
  The US screen and local market files are rebuilt from external sources.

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
  Choose the RS period in Display. Hover RS for all three ranks and the
  change in weighted RS. Hover ADR for tightness. In narrow cells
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

