# Chartview Desktop

A local chart review workstation for Indian and US equities. Load a watchlist, update daily prices once, then page through multi-timeframe charts from SQLite.

**[Release history](CHANGELOG.md) · [User guide](README.txt) · [Contributing and Git basics](CONTRIBUTING.md)**

| Workflow | Tools |
| --- | --- |
| Review a universe | Real or Heiken Ashi candles, daily through quarterly, flags and watchlists |
| Find setups | Setup Radar, HA coils, breakout screens, relative strength and industry membership |
| Follow leadership | Stock matrix, market performance replay, sector rotation and group strength |
| Track decisions | Pivots, anchored VWAP, EOD alerts, event log and journal |

## First run on Windows

Install Git and Python 3.12. In Command Prompt run

```bat
git clone https://github.com/parth4947/chartview-desktop.git
cd chartview-desktop
py -3.12 -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install -r requirements.txt
india_run.bat
```

Use **us_run.bat** for the US. Keep the terminal open while using the browser. In a new terminal reactivate the environment before launching. No watchlist required. The first run downloads price history and may take a while. After market close use **Sync EOD**. Press **?** for keyboard shortcuts.

To use your own universe, place a TradingView TXT, CSV or XLSX export in `input` (India) or `input_us` (US). The newest file takes priority. Move your exports outside that folder to restore the default universe.

| Task | India | US |
| --- | --- | --- |
| Fetch prices and open | india_run.bat | us_run.bat |
| Open cached data | india_open.bat | us_open.bat |
| Restart from cached data | india_restart.bat | us_restart.bat |
| Refresh supported constituent lists with the server closed | india_members.bat | us_members.bat |

Includes 36 Indian and 29 US groups with constituent snapshots from 13 December 2026. Memberships change over time. Use the members scripts to refresh supported groups. The default US download skips stocks exclusive to the Nasdaq Composite and Russell 2000 to limit initial traffic. Both lists remain available. Import additional symbols for price coverage. Only locally priced stocks can be charted. Prices download from external providers. The app runs a local Python web server on your computer. Index sync requires sessions with at least three locally priced symbols. India starts with up to 252 qualifying sessions. Data availability depends on external providers. Some themes may lack holdings. Alerts run on price checks, with no live monitoring service.

After an update, let **Sync EOD** finish. Double-click the restart file for your market in the Chartview folder. It replaces the local server and opens the browser without downloading prices. Keep the new terminal window open. Press **Ctrl + Shift + R** if you return to an older browser tab. For versions predating the restart files, close the previous server window first.

## Reading the market matrix

Open **Markets → Matrix → Sectors** or **Themes**. Try **1M** and **Emerging first**. Each row shows the group's rank, movement over five sessions, returns over several windows and the stocks behind the selected window. Click a return column to change the window. **Up / priced** counts stocks with positive price returns among those with both closes, even when comparing against a benchmark.

**Strongest** orders groups by return. **Leaders first** prioritizes positive top-five groups beating the benchmark. **Emerging first** prioritizes positive outperformers that gained at least three places and improved their lead over the benchmark. **New top 5 first** highlights groups that crossed into the top five, even during a decline. **Most ranks gained** orders by rank change alone. Search and Pinned preserve the full category ranks.

Large rows show the strongest and weakest stocks. Click **+N** to see the rest, including unpriced members. Gray dashes indicate missing data. The legend shows the selected window's scale. Other columns scale with their own timeframes. Relative values are in percentage points.

Choose **Mini charts** for up to 60 real closes per group and stock, or **Tiles** for the compact view. The chart under each group name follows its own price series. Shorter group histories fill the available width. Hover for the dates. **D / W / M** switches the mini charts and hover charts together. The colored header still measures your selected return window. For example, **10D** with **W** shows the 10-session return above a weekly price line. Each line scales to its own range.

Hover for candles, volume, EMA 10 and EMA 20 calculated on the chosen timeframe. The dashed red stock AVWAP starts on the highest day of the Rising Cup reference week. This uses the highest weekly high in the last 24 weeks excluding the two most recent weeks, with at least 14 weeks of history and usable volume. It uses daily OHLC4 and volume even on weekly and monthly charts. It is a visual reference only and does not qualify a setup or affect ranks.

**← / →** step through sessions. Replay uses current membership and cuts both chart types off at the chosen date. Click a name to open the full charts with the latest available history. **Back to Markets** returns to the matrix.

Use **AVWAP** to show or hide the dashed line on stock mini charts. Chartview remembers this choice across Matrix, Setups and Strength in the same browser and market. Sector, index and theme mini charts show prices only. Hover previews keep their indicators even if you hide the line on mini charts.

## Reading Pockets of strength

In **Setups**, use **Mini charts → D / W / M** to see daily, weekly or monthly prices beside each symbol. Select **Off** for compact rows. Blue tracks closing prices and dashed red tracks swing-high AVWAP where available. Hover over a mini chart here or in **Strength** for candles, volume, EMA 10, EMA 20 and the available AVWAP. The charts do not change which stocks qualify.

In **Strength → Mini charts**, select a group to see its current matches. The percentage above each stock chart is the last close's distance from AVWAP. A dash means the reference is unavailable. Expand the pass count for coverage and comparison details, or choose **Table** for the original view. Changing the comparison date affects group statistics only. Click a stock to open its chart.

Use **↑ / ↓** to select a group and **→** to enter its chart grid. Move between stocks with the arrow keys, press **Enter** to open a chart or press **←** from the first column to return to the groups.

Open **Setups → Strength**. Start with **Emerging** for broader participation or **New top 5** for rank changes. Select a row to check coverage before opening its matches. The filters can overlap. **How to read** shows the exact rules.

For a screen with 133 matches among 832 stocks, suppose 6 of 15 screened Realty stocks qualify and the local library knows 32 Realty stocks.

| Measure | Example | Question |
| --- | --- | --- |
| Within | 6 / 15 = 40% | How common is this setup in the screened part of Realty? |
| Of known | 6 / 32 = 18.8% | What fraction of the known group have I confirmed? |
| Coverage | 15 / 32 = 46.9% | How much was screened? The remaining 17 are unknown. |
| Hit share | 6 / 133 = 4.5% | How much of my results list is Realty? |
| Edge | 40% minus 16% = +24 percentage points | How far above the overall rate is it? |
| Change | 4 to 6 hits among the same 15 = +13.3 percentage points | Is participation expanding? |

Compare with an earlier saved market date. Chartview keeps up to 60 setup snapshots, applies current membership, scope and dismissals, and compares stocks observed on both dates. This is a review aid with current classifications, not a historical reconstruction of index membership. Search-filtered results, Radar and chart subsets show current participation only.

For price confirmation open **Markets → Table**, choose a category and window, then click a row. Use Left and Right or Play to move in time. Click again or press Esc to release. Ranks use the selected rolling return across the category. The small line tracks up to 21 rank observations with first place at the top. Price badges compare with five sessions earlier. A new top-five group can still have a negative return. Use **Rank guide** for the price rules.

## How it works

- `chartview.py` reads exports, manages SQLite and serves the browser locally. `chart_cache.py` prepares chart data.
- `price_history.py` applies guarded historical adjustments. `indicators.py` computes series before display slicing. `research.py` supports screening and review.
- `market_sources.py` downloads provider data. `market_library.py` connects market groups to the stock universe.
- `static/` contains HTML, CSS and JavaScript. Chart rendering uses [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) under its [bundled license](lib/LICENSE-lightweight-charts.txt).

Keep the app local. Exports, SQLite databases, browser settings, journals and caches are personal state. Back them up separately. Git tracks source only. Avoid cloning inside an existing Chartview installation because older builds discover shared folders in the parent directory.

## Releases and permissions

Each numbered tag represents a preserved folder imported into a single source tree, with local resources excluded and shared dependencies supplied. The v16 family includes cold-start changes for empty market libraries. Historical instructions may reference the previous folder layout. Main includes the latest release and repository maintenance.

No license has been granted for the original project code. Third-party licenses remain in effect. Please ask the maintainer before redistributing or reusing the code. Check provider terms before using data. Verify prices and adjustments independently.
