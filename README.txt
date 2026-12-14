CHARTVIEW v12 (local viewer for TradingView screener exports)

INSTALL ALONGSIDE v11
  1. Copy the v12 folder into your main repo folder, right next to v11, data, input, data_us, input_us and config.json.
  2. Lightweight Charts 5.2.1 is loaded automatically from v12\lib or ..\v11\lib (100% offline).
  3. Close any older Chartview window first (port 8765 / 8766).
  4. Run v12\india_run.bat or v12\india_open.bat (US: us_run.bat / us_open.bat).

WHAT IS NEW IN v12
  1. Same upfront download workflow, much faster:
     - india_run.bat downloads all missing/overlap data first (authentic 60-symbol batches, 14-day overlap,
       weekly 120-day deep split check, holiday flat-candle clean-up, alerts, indices, Drive backup).
     - ZERO Yahoo downloads while flipping pages. Every chart reads from local SQLite WAL + 256-chart LRU cache.
     - No 50+ MB static HTML build wait. india_open.bat opens in ~1 second instead of 35-90 seconds.
     - SQLite WAL mode + batched commits + incremental metrics_cache (100% rollback-safe with v11).
     - Google Drive backup runs in the background after opening the browser, with 6-try PermissionError retry.
  2. Live Sync EOD button in Row 1:
     - Click "Sync EOD" anytime inside the browser to download the latest EOD data, refresh charts/alerts/indices,
       and back up to Google Drive with live progress and logs.
     - Use the dropdown next to Sync EOD (or drag-and-drop onto the window) to upload a new export or switch input files.
  3. Cleaner elite UI with ALL separate toggles preserved:
     - Row 1: D W M Q, Cand / HA / Line, Grid (includes 3x3), EMA menu, RSI spread, haDelta, Height slider,
       Sort, Filter, Inside Bar, AVWAP, compact status, Sync EOD.
     - Row 2: Export list / Flagged / Alerts, Indices / Industries, Watchlists, 52WH, ATH line, Volume menu,
       Values, Focus, Prev / Next, Page, Search, Issues.
     - Slide-over Filter Drawer (with Saved Filter Presets) keeps charts visible while you build scans.
     - Slide-over Sync / Issues Drawer includes One-Click Cliff Resolution (Apply xFactor, Mark Real, Audit RSI).

ALL v11.1 FEATURES AND KEYBOARD SHORTCUTS ARE PRESERVED INTACT
  Left / Right, PageUp / PageDown  page (or step stocks in Focus view)
  Home / End  first or last page
  D W M Q  timeframe       C  candles       H  Heiken Ashi       L  line (real closes)
  Up / Down arrows  cycle Cand, HA, Line
  1 2 3 4  EMA 10, 20, 50, 200       R  RSI spread pane     T  haDelta pane
  [ and ]  indicator pane height     G  next grid (2x2, 3x2, 3x3, 2x1, 1x1)
  V  next view                       S  legend values       I  Inside Bar     Y  52WH badge
  X  quick flag hovered chart        A  alerts hovered chart
  P (or Alt+click bar)  pivot line and AVWAP menu
  F (or double-click chart)  Focus view (D, W, M, Q linked crosshair)
  /  find symbol                     Esc  close popovers, drawers or Focus view
