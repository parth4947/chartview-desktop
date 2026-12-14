CHARTVIEW v13.7 (Weekly, Monthly & Quarterly Heiken Ashi Consolidation Coil Screeners)

INSTALL / UPGRADE OVER v13 / v13.6
  1. Close any running Chartview black window (port 8765 / 8766).
  2. Replace your v13 folder with this upgraded v13 folder (keep data, input, data_us, input_us, config.json untouched).
  3. Run v13\india_open.bat (or india_run.bat).
     Note: CACHE_SCHEMA bumped to v13_5 so metrics_cache and index_cache refresh once automatically on first open;
     all subsequent opens return to ~2-second cache-hit speed. v11/v12 rollback stays intact.

WHAT IS NEW IN v13.7 (built cleanly on v13.6)
  1. Three New Higher-Timeframe Heiken Ashi Coil Screeners in Setups & Screens (now 13 setups total):
     - Weekly HA Coil (`ha_coil_w`): prior weekly impulse (+22%+ with 2+ strong green HA bars) followed by
       3 to 9 finished tight Weekly HA indecision bars (box <= 22%, <= 40% retrace) above 10W/30W EMA.
     - Monthly HA Coil (`ha_coil_m`): prior monthly impulse (+35%+ with strong green HA bars) followed by
       2 to 6 finished tight Monthly HA indecision bars (box <= 30%, <= 42% retrace) above rising 10M EMA.
     - Quarterly HA Coil (`ha_coil_q`): prior quarterly impulse (+45%+ with 2+ strong green HA bars) followed by
       2 to 4 finished tight Quarterly HA indecision bars (box <= 35%, <= 45% retrace) in upper 30% of
       multi-year range above 10Q/4Q EMA.
     - Forming-bar protection: HA indecision clusters are evaluated strictly on COMPLETED bars so an early
       forming month/quarter never creates false tight-candle hits; real daily closes drive Forming,
       Fresh Breakout, and Climbing stages against the real-price box ceiling.
     - Note column shows cluster length, real box depth, prior run %, and HTF RSI spread polarity (RSI+ / RSI-).
     - Clicking "Open Results in ChartView" or "Chart" on any HA Coil setup opens directly on W, M, or Q with
       the minimal Pattern box overlay (key O) drawn around the coil.
  2. Includes all v13.6 features:
     - Upgraded Weekly Rising Cup + AVWAP (-3% AVWAP floor, Branch A/B/C, W-SUN peak boundary), Scope selector,
       sortable Setups table + RS 3M column, StockCharts-style JdK RRG (3 layout sizes), backtick/Up/Down
       chart-type cycling, Focus view (key F), and zero-Yahoo page flips.
