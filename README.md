# Chartview Desktop

A local chart review workstation for Indian and US equities. Load a watchlist, update daily prices once, then page through multi-timeframe charts from SQLite.

**[Release history](CHANGELOG.md) · [User guide](README.txt) · [Contributing and Git basics](CONTRIBUTING.md)**

| Workflow | Tools |
| --- | --- |
| Review a universe | Real or Heiken Ashi candles, daily through quarterly, flags and watchlists |
| Find setups | Setup Radar, HA coils, breakout screens, relative strength and industry membership |
| Follow leadership | Market performance replay, sector rotation and group strength |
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
| Refresh supported constituent lists with the server closed | india_members.bat | us_members.bat |

Includes 36 Indian and 29 US groups with constituent snapshots from 13 December 2026. Memberships change over time. Use the members scripts to refresh supported groups. The default US download skips stocks exclusive to the Nasdaq Composite and Russell 2000 to limit initial traffic. Both lists remain available. Import additional symbols for price coverage. Only locally priced stocks can be charted. Prices download from external providers. The app runs a local Python web server on your computer. Index sync requires sessions with at least three locally priced symbols. India starts with up to 252 qualifying sessions. Data availability depends on external providers. Some themes may lack holdings. Alerts run on price checks, with no live monitoring service.

## How it works

- `chartview.py` reads exports, manages SQLite and serves the browser locally. `chart_cache.py` prepares chart data.
- `price_history.py` applies guarded historical adjustments. `indicators.py` computes series before display slicing. `research.py` supports screening and review.
- `market_sources.py` downloads provider data. `market_library.py` connects market groups to the stock universe.
- `static/` contains HTML, CSS and JavaScript. Chart rendering uses [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) under its [bundled license](lib/LICENSE-lightweight-charts.txt).

Keep the app local. Exports, SQLite databases, browser settings, journals and caches are personal state. Back them up separately. Git tracks source only. Avoid cloning inside an existing Chartview installation because older builds discover shared folders in the parent directory.

## Releases and permissions

Each numbered tag represents a preserved folder imported into a single source tree, with local resources excluded and shared dependencies supplied. The v16 family includes cold-start changes for empty market libraries. Historical instructions may reference the previous folder layout. Main includes the latest release and repository maintenance.

No license has been granted for the original project code. Third-party licenses remain in effect. Please ask the maintainer before redistributing or reusing the code. Check provider terms before using data. Verify prices and adjustments independently.
