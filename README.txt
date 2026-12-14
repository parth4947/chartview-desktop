CHARTVIEW v13.6 (Upgraded Weekly Rising Cup + AVWAP Detector, RRG Fixes & Scoped Setups)

INSTALL / UPGRADE OVER v13 / v13.5
  1. Close any running Chartview black window (port 8765 / 8766).
  2. Replace your v13 folder with this upgraded v13 folder (keep data, input, data_us, input_us, config.json untouched).
  3. Run v13\india_open.bat (or india_run.bat).
     Note: CACHE_SCHEMA bumped to v13_4 so metrics_cache and index_cache refresh once automatically on first open;
     all subsequent opens return to ~2-second cache-hit speed. v11/v12 rollback stays 100% intact.

WHAT IS NEW IN v13.6
  1. Upgraded Weekly Rising Cup + AVWAP (`rising_cup`):
     - Widened Swing-High AVWAP reclaim floor from -1.5% to -3.0% so emerging candidates appear early.
     - Branch A (2+ rising weekly closes): wc[-1] > wc[-2] > wc[-3] with close >= -3% of AVWAP -> "AVWAP +X.X%"
     - Branch B (1st rising weekly close): catches the very first weekly turn up after a 2+ week pullback
       when close > 10W EMA and >= -3% of AVWAP -> "AVWAP +X.X% | 1W"
     - Branch C (Tight Consolidation / Inside Week on AVWAP): catches a weekly inside bar or tight pause
       (>= -1.5% from prior week close) after a rising week while holding >= -1% of AVWAP -> "AVWAP +X.X% | IB"
     - Exact W-SUN week end boundary for daily peak AVWAP anchor (safe on Monday exchange holidays).
  2. Includes all v13.5 features & fixes:
     - DPI-safe StockCharts-style RRG (Std 50/50, Large horizontal scroll, Full stacked), Up/Down spotlight nav,
       NIFTY 50 / S&P 500 / Universe / Parent benchmarks, Scoped Setup Screens, Pattern Overlays (key O),
       sortable Setups table + RS 3M column, and backtick (`) chart-type shortcut.
