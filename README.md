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
Chartview.bat
```

**Chartview.bat** opens India and starts both markets. Use the **India / US** button beside the date to switch in the same tab. The selected panel follows you. The servers use ports 8765 and 8766 and keep separate data, watchlists, charts and journals. Leave the window open. A first download can take a while. Subsequent launches open cached prices. Run **Sync EOD** after each market closes. It updates only the market you are viewing.

**Manage.bat** offers restart, index membership refresh and backups. Let active syncs finish before restarting. After updating from an older release, close the previous servers once, open Chartview.bat and press Ctrl + Shift + R in old browser tabs.

### Moving to another computer

The project includes the group rules and starting lists. First launch or Sync EOD downloads stock data. Local price history makes later launches faster. A fresh download can differ if a provider revises prices or drops a symbol.

Keep personal files from `data/` and `data_us/` such as watchlists, flags, alerts, pivots, AVWAPs, dismissed scans and manual corrections. Include your list folders, exports in `input/`, `config.json` and the `workspace/` folder for journals and Radar history. Close the app before copying databases. Browser-local settings such as pinned groups are separate.

The built-in backup includes a compressed price database and selected personal files. It does not cover the entire workspace or imported files. Automatic restore needs the compressed price backup. You can keep personal files separately and download prices again if you prefer.

## Stock lists and imports

- **India** starts with the Indian market library or the newest TradingView export in `input/`. Use the Sync menu to change this universe.
- **US** builds a screened list on first download and at Sync EOD. It accepts current USD common shares listed on Nasdaq or NYSE with market cap at least $500 million and a closing price above $10. Orange names flag market caps below $1 billion. The screen excludes preferred shares, depositary receipts, ETFs and other instruments. Missing or stale prices stay out. A failed screen refresh leaves the last successful list available. Check the date before reviewing.
- In **Charts → Watchlists → Import CSV / Excel**, choose a file and preview the counts. Create a list or add unique symbols to an existing one. A Symbol or Ticker column works, optionally with Exchange. US examples include `NVDA`, `NYSE:IBM` and `BRK.B`. A US import cannot override the stock screen. India can fetch history for additional symbols. Dragging a file into US also opens watchlist import.

## India markets

**Quick view** is a shortlist from the **Nifty library**. Each index appears once in the library. Use **Broad market** to compare size segments, **Sectors** to spot business areas gaining strength and **Nifty themes** for ideas that can cross sector boundaries. For example, the India Defence index includes shipbuilders as well as electronics companies. These views use published index prices and constituent files from [Nifty Indices](https://www.niftyindices.com/indices/equity/thematic-indices). Run the membership refresh in Manage.bat to update Nifty constituents.

**Industries** compares close peers. In Matrix, type a ticker and switch families to follow it. Hover for its industry and themes, or right-click **Industry peers** to compare the full group over the same dates. ASTRAMICRO belongs to Aerospace & Defence and also to Nifty India Defence. GROWW belongs to Brokers & Exchanges.

- The [built-in list](markets/india_industries.json) needs no spreadsheet. Sync EOD checks the [TradingView India screen](https://in.tradingview.com/markets/stocks-india/sectorandindustry-industry/), combines related businesses and applies [company-specific rules](markets/india.py). Each eligible common share gets one primary industry. Current quotes on both exchanges count once by ISIN, preferring NSE. Funds, REITs, InvITs and partly paid shares are excluded. The last complete list stays available if refreshing fails. Check its date above the chart.
- The industry floor is ₹1,000 crore with no turnover filter. Orange labels indicate ₹1,000 crore to under ₹5,000 crore on the latest screen. Personal lists, exports and the official Nifty rosters keep their own coverage. Older industry spreadsheets are ignored.
- Each daily industry move averages the available constituent returns equally. Charts require at least three usable returns per day. Check **Up / priced** for participation, especially in small groups. Replay uses current membership and cap labels, so past ranks can change when the list changes.

## US markets

Turn on **Major stocks** beside the market switch to show stocks with at least $1 billion in market cap and approximately $25 million in daily trading value (current price × 30-day average volume). Missing volume excludes a stock from this view. Chartview remembers the switch in your browser. It narrows visible members, setup counts and breadth while preserving watchlists, group price histories and full-universe RS ranks. Switch it off to see all eligible names again.

Six benchmark indices retain their published price series. The stocks underneath are restricted to the eligible list, so their returns can differ from the index. Dow and Russell membership use DIA and IWM as proxies. The Nasdaq Composite uses screened Nasdaq listings. Other rosters use S&P and Nasdaq public lists. Check membership dates when providers are unavailable.

**Quick view** combines the six benchmarks with six sectors for a first pass. **US library** combines all benchmarks, sectors and themes once each. **Industries** and **My IDX** are separate. In the Matrix, enter a ticker like MU and switch tabs to follow it. Right-click a stock and select **Industry peers** to see the whole group over the same dates.

Chartview uses [TradingView sectors](https://in.tradingview.com/markets/stocks-usa/sectorandindustry-sector/) and [industries](https://in.tradingview.com/markets/stocks-usa/sectorandindustry-industry/) as inputs. [US classification rules](markets/us_groups.py) assign a single primary sector and industry to each screened stock. For example, MU is in Memory & Storage, AMAT is in Chip Equipment and NVDA is in Semiconductors. Liquidity and recent price moves do not determine which groups exist. Use the Matrix leadership sorts to find rising groups. Replay uses the current membership and size labels.

**Themes** are overlapping, manually curated stock baskets in [markets/themes.csv](markets/themes.csv). Each row names a theme and space-separated tickers. Edit it and restart to customize. Groups need three eligible stocks. US sector, industry and theme charts are equal-weight series built from local stock prices. They have local chart IDs and no corresponding exchange ticker. No ETF price is substituted. These are review tools and cannot guarantee liquidity or quality.

The US screen uses the TradingView scanner. Stock and US index history use Yahoo Finance. External endpoints, coverage and availability can change. Check prices and corporate actions independently. Alerts run on price checks only.

## Using an existing TradingView chart

Load the optional **Chartview TradingView Link** extension once per browser profile. In Brave open `brave://extensions` or in Chrome open `chrome://extensions`. Turn on **Developer mode**, choose **Load unpacked** and select the [tradingview-link](tradingview-link) folder containing `manifest.json`. Keep the folder in place. Refresh Chartview and open **Shortcuts** to check the link status. After changing extension files, reload the extension on that page and refresh Chartview again.

Open TradingView and Chartview in the same profile. **Click a stock name** to switch to the most recently used TradingView chart. **Shift-click** changes the chart in the background. **Alt-click** copies the exchange-qualified symbol. **Ctrl-click** or **Cmd-click** deliberately opens a separate tab. Arrow keys, hovering and scrolling stay local.

| Where you click | Settings sent to TradingView |
|---|---|
| Charts, Focus, Tracker or Radar | The corresponding chart's interval and style |
| Matrix or a Setup with mini charts | The candle preview interval |
| Bars or Table members, Setups without mini charts | The main Charts settings |
| Rotation stock rows | The rotation interval, with the preview's candles when mini charts are on |

For example, in Tracker select **W** and **HA** and click a ticker to request weekly Heikin Ashi. Click a percentage to review locally. Matrix returns and mini charts still open local charts. In the market member table, use the arrow keys and **Enter** for local charts. A TradingView link opens current data even during historical review. It does not transfer drawings or replay dates.

The extension listens for ticker clicks on localhost or 127.0.0.1 at ports 8765 and 8766. It only targets chart pages on www.tradingview.com, in.tradingview.com and tradingview.com. If no such chart is open, it opens one. The in-place controls depend on TradingView's web interface and can change. If unavailable, the extension can reload the same layout using a chart URL. Without the extension, Chartview requests a named browser tab. Direct links alone cannot guarantee tab reuse or chart style.

### Filtering stocks by ADR % and RSI Spread

Use **ADR / RSI** to combine an optional ADR range with one RSI Spread condition on D, W, M or Q. Above and below zero test the current value. Crossed above requires a previous value at or below zero and a positive current value. Crossed below requires a previous value at or above zero and a negative current value. The scan uses the running bar through the selected session and compares it with the prior bar on the selected timeframe.

The circle marks only the latest upward zero crossing in the displayed RSI pane through the replay date. Forward bars cannot move it. The circle follows the chart timeframe, which can differ from the filter timeframe. Toggle it in the filter, Charts → Display or Grid / Focus replay.

Use **ADR / RSI** in Markets, Rotation member charts or Setups. Enter a minimum, a maximum or both. For example, a minimum of 3 includes stocks with a 20-session average daily range of at least 3%. The limits are inclusive and shared across these views until you clear them or refresh. Stocks without a full reading are excluded while a limit is active.

Markets uses the selected end session, including in Tracker replay. Rotation filters the current member page at the selected point, using the last trading day of each weekly bar. Setups uses the latest reading. Group returns and market-wide RS ranks stay unchanged.

## Replaying a page of charts

**Forward** in Grid, Focus and Tracker replay reveals later candles, volume, indicators and anchored VWAP through the latest stored session. The dashed divider separates the solid replay chart from the faded outcome. If the selected week, month or quarter was still forming, its later result appears beside the partial candle, dated at the last available session of that period. The legend, RS and drawing tools stay on the replay side. Forward starts off for each new replay.

Use **Charts → Replay** on a grid or in Focus. Each replay opens at the latest available session for the selection. Choose an earlier date or drag the slider, then use **Play**, **Space** or the arrow keys. Non-trading dates use the preceding available session. Double-click a grid chart to follow it on daily, weekly, monthly and quarterly panels. **Esc** restores the original page.

Use **C** for candles, **H** for Heikin Ashi and **L** for a closing-price line. Grid replay also supports **D**, **W**, **M** and **Q**. Changing these controls keeps the replay date and leaves your usual chart settings alone.

The selection stays fixed. Each frame uses stored prices through the selected session, including the developing week, month and quarter. Names with no history yet keep an empty slot. Earlier dates do not rerun filters or establish whether a stock qualified for a setup back then.

Saved pivots and AVWAPs follow the stock into replay. Use **Draw** and click a candle, **Alt+click** it, or hover and press **P**. Set a pivot at the real close or anchor VWAP to a day. On W/M/Q, choose the high or low day within the selected bar through the replay date. This fixes the anchor date even if a later session makes a new extreme. Each AVWAP uses daily OHLC4 weighted by volume through the displayed session.

Practice AVWAPs are purple. **Hide** affects only this replay, **Restore saved lines** resets the stock's drawings, and exiting discards practice edits. Rewinding before an anchor hides its line. A saved pivot on a developing bar waits until its close is known. Today's selection and manually chosen levels can reflect hindsight.

In **Radar**, use the chart type selector beside D/W/M/Q to choose Candles, HA or Line. The choice is remembered separately for each market.

## Learning from Journal

During a scan, choose one stock you would prioritise and one you would pass on. Press **K** over a chart or a Setup row, use **Record** in Radar, or right-click a Matrix stock. **Insert prompts** helps you describe what would confirm or invalidate your idea. A note belongs to one stock and session. Opening it again lets you edit it.

For example, mark a tight weekly base **Priority** and a similar but extended stock **Passed**. Write down why before looking ahead. After more sessions arrive, open **Journal → Compare decisions**. Look at the 5, 10 and 20-session median returns, positive counts and sample sizes. Use the same setup search for both groups. Revisit surprises with **Replay** and append lessons to the original notes. Changing the decision changes the comparison.

The comparison separates live review and replay. It uses closing prices, without entries, exits or costs. Each observation needs enough subsequent sessions for the relevant horizon. A replay record on a date already saved opens the existing note and keeps its original source.

## Reading Overview

Pick a card, choose **1M** through **1Y**, then hover over the plot or use the left and right arrow keys. The cards follow the selected trading day. Each percentage is the share of priced stocks above their own EMA. A stock can be above its 10-day EMA and below its 20-day EMA. The history tracks members of today's universe with a price on each date, so it cannot reconstruct past membership.

**Group leaders** shows the latest session independently of the breadth cursor. The left list covers the full Nifty or US library. Choose **Sectors only** to exclude broad indices and themes. Industries rank separately. Click a group to inspect its stocks in Tracker.

**Combined** adds the ranks of 5-session and 21-session price returns, giving each equal weight. Lower sums rank higher. Equal scores share a rank, with weekly rank then name deciding display order within five slots. The small ranks beside each return show which period is driving the result. **Improving fastest** and **Weakening fastest** compare combined rank with five sessions ago. A rising rank can still mean a loss. Missing endpoints are skipped and movement is withheld if fewer than 80% of the larger field have comparable ranks.

**Breadth shifts** compares the latest close with five sessions earlier for stocks with enough history on both dates. Regained counts stocks that ended above the EMA after starting at or below it. Lost counts moves the other way. Click either count to open those stocks. The shifts and setup activity always reflect the latest data.

## After the close

Open **Markets → Tracker** in India or the US. Start with **Today** and **Sectors**. The left table ranks groups and counts rising and falling members. The middle table ranks their stocks. Click a heading to sort. Choosing **1W**, **1M**, **3M**, **6M** or **1Y** keeps **Today** in both tables and adds the selected return beside it. The periods use 5, 21, 63, 126 or 252 benchmark sessions. Up / Dn counts members over the selected period. Returns require real closes at both endpoints. Missing returns show a dash and stay out of the counts.

Use **← →** for groups, **↑ ↓** for stocks, **D / W / M / Q** for timeframes and **F** for a larger chart. Press **X** to toggle a flag. Right-click a stock or use **Flag / List** to choose a color, save it to a watchlist or record it in the journal. **Open charts** sends the priced stocks in the middle table to the grid.

**Auto AVWAP** previews the volume-weighted price from the daily high of the swing week used by Weekly Cup. It needs enough history and volume. A preview alone says nothing about setup qualification. **+ Draw** then click a bar, or Alt-click directly, to save a pivot or AVWAP. Saved lines are shared with Charts and stay visible with Auto off.

**Major stocks** beside the market switch filters members and breadth while keeping the original group history and full-universe RS ranks. India uses known caps of at least ₹5,000 Cr, with no turnover rule. US uses at least $1B and estimated daily turnover of at least $25M. Orange labels mark smaller stocks with known caps. Each market remembers its setting.

### Reading stock RS

**RS 3M** is the default on every fresh page. It ranks the last 63 stock sessions of returns. **RS 1M** ranks the last 21. Use the RS menu in Tracker, Bars, Table or Rotation, or **Charts → Display** for Grid and Focus. Each view keeps its own choice during review. Picking an RS sort in Charts also switches the badge.

**RS 12M** combines trailing returns ending at the same real close, with 40% on 63 sessions and 20% each on 126, 189 and 252 sessions. These windows overlap. A large advance earlier in the year can keep the score high during a consolidation. Stocks need at least 63 sessions of returns. Until all four windows are available, the longest available window fills each missing longer one.

Chartview ranks eligible stocks with a close on the same date across the full local market. The scale runs from 1 to 99, with ties sharing their average rank. An RS of 90 is roughly the top tenth of that market. It says nothing about the size of a stock's gain or its next move.

Tracker shows **12M / 3M / 1M** side by side, including in Replay. The selected period controls RS sorting and the green cell fill at 80 or higher. A blue circle marks each comparison rank of 80 or higher. The two small buttons beside the RS selector show or hide comparisons independently. Tracker remembers these choices in your browser.

In **Charts → Filter**, combine **1M RS Rating at least** (default 80) with the 3M and weighted 12M minimums. Each enabled condition must pass. Missing ranks are excluded. The scanner checks the latest data. Grid and Focus replay keep the original selection.

**RS 3M/1M** plots 63-session (blue) and 21-session (orange) return ranks in one pane. Switching D/W/M/Q changes the sampling frequency. Each point uses the last available trading session of the candle, through the replay date for a developing bar. Hover for the date and values. Triangles show transitions across 80 between plotted observations. The 80–100 zone fills half the vertical scale. Compare the numbers when judging the size of a move. History uses the current universe, so historical membership can differ. Check the date in the pane against the Tracker table date when a stock has a newer close than the benchmark.

Use **1M** in the toolbar for monthly percentage gains and **RS 1M** for how those gains rank across the market. **RS Surge** still measures the change in the weighted 12M rank over 21 sessions. Radar and Setups show 3M first. Use **Columns** in Setups to show 1M. New Journal entries record 3M RS for the observation date. Older recorded ranks retain their 12M label.

Green fill across the stock name and RS cells marks **RS ≥ 80** for the selected period, even when sorted by return. Bars, Table and Rotation show current ranks. Use Tracker replay for historical ranks. A group can have no green stocks. Percentage colours still show the direction of price moves.

### Replaying Tracker

**Replay** opens at the latest benchmark session independently of Matrix. Choose a date, drag the slider or press **Shift + ← / →** to step through sessions. Weekends and holidays use the preceding available session. **Play** follows the selected stock as both lists reorder. **Today** refers to the displayed session. If there is too little benchmark history for the selected period, Tracker switches to **Today**. **Latest** jumps to the end and **Exit replay** or **Esc** returns to normal review.

Prices, breadth, stock ranks, developing candles and swing AVWAP use data through the selected session. The first historical rank calculation may take a few seconds. RS is reconstructed using today's local universe and available price history. Stocks since removed can be missing, introducing survivorship bias. Membership, size filters, flags and watchlists reflect the current market and your current choices. Saved lines are read-only in Tracker replay. Flags and list changes still save, journal notes use the displayed session and **Open latest charts** opens full history.

## Reading the market matrix

Open **Markets → Matrix → Sectors** or **Themes**. Try **1M** and **Emerging first**. Each row shows the group's rank, movement over the selected Rank Δ period, returns over several windows and the stocks behind the selected window. Click a return column to change the window. **Up / priced** counts stocks with positive price returns among those with both closes, even when comparing against a benchmark.

Right-click a local stock tile or mini chart, or use its **•••** menu, to set a coloured flag, manage watchlists or record a Journal observation. Only flags appear on the tile. Flags and watchlist changes apply to your current lists. Journal uses the last available stock close through the Matrix date.

**Strongest** orders groups by return. **Leaders first** prioritizes positive top-five groups beating the benchmark. **Emerging first** prioritizes positive outperformers that gained at least three places and improved their lead over the benchmark. **New top 5 first** highlights groups that crossed into the top five, even during a decline. **Most ranks gained** orders by rank change alone. Search and Pinned preserve the full category ranks.

Both rows show the highest returns in descending order. Click **+N** for the full list, including unpriced members, then **Show less** to collapse it. Gray dashes indicate missing data. The legend shows the selected window's scale. Other columns scale with their own timeframes. Relative values are in percentage points.

Choose **Mini charts** for up to 60 real closes per group and stock, or **Tiles** for the compact view. The chart under each group name follows its own price series. Shorter group histories fill the available width. Hover for the dates. **D / W / M** switches the mini charts and hover charts together. The colored header still measures your selected return window. For example, **10D** with **W** shows the 10-session return above a weekly price line. Each line scales to its own range.

Hover for candles, volume, EMA 10 and EMA 20 calculated on the chosen timeframe. The dashed red stock AVWAP starts on the highest day of the Rising Cup reference week. This uses the highest weekly high in the last 24 weeks excluding the two most recent weeks, with at least 14 weeks of history and usable volume. It uses daily OHLC4 and volume even on weekly and monthly charts. It is a visual reference only and does not qualify a setup or affect ranks.

**← / →** step through sessions. Replay uses current membership and cuts both chart types off at the chosen date. Click the ticker for TradingView or the rest of the tile to open local charts with the latest available history. **Back to Markets** returns to the matrix.

Use **AVWAP** to show or hide the dashed line on stock mini charts. Chartview remembers this choice across Matrix, Setups and Strength in the same browser and market. Sector, index and theme mini charts show prices only. Hover previews keep their indicators even if you hide the line on mini charts.

## Rotation rankings

In **Rotation**, mini charts beside each name follow the daily or weekly RRG setting and the selected point in playback. Weekly points use the first trading day as their label and include prices through the end of that trading week. Hover over a name or line for candles and both EMAs. Stock rows also support the shared AVWAP switch. Turn off **Mini charts** for compact rows. Clicking a row still spotlights it on the graph.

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

For price confirmation open **Markets → Table**, choose a category and window, then click a row. Use Left and Right or Play to move in time. Click again or press Esc to release. Ranks use the selected rolling return across the category. The small line tracks up to 21 rank observations with first place at the top. **Rank Δ** compares the same rolling return rank with 1W (5 sessions, default) or 1M (21 sessions) earlier across Bars, Table, Matrix and Tracker. With 1M returns and 1W Rank Δ, #3 ↑6 means the group ranked ninth on monthly returns a week earlier. Click the Rank Δ column in Tracker to sort by places gained or lost. Hover for dates and ranks. Replay uses the selected session as the endpoint. Search and pins preserve category ranks. A dash means there is insufficient comparable history. A new top-five group can still have a negative return. Use **Rank guide** for the price rules.

## How it works

- `chartview.py` reads exports, manages SQLite and serves the browser locally. `chart_cache.py` prepares chart data.
- `price_history.py` applies guarded historical adjustments. `indicators.py` computes series before display slicing. `research.py` supports screening and review.
- `market_sources.py` downloads provider data. `market_library.py` connects market groups to the stock universe.
- `static/` contains HTML, CSS and JavaScript. Chart rendering uses [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) under its [bundled license](lib/LICENSE-lightweight-charts.txt).

Keep the app local. Exports, SQLite databases, browser settings, journals and caches are personal state. Back them up separately. Git tracks source only. Avoid cloning inside an existing Chartview installation because older builds discover shared folders in the parent directory.

## Releases and permissions

Each numbered tag represents a preserved folder imported into a single source tree, with local resources excluded and shared dependencies supplied. The v16 family includes cold-start changes for empty market libraries. Historical instructions may reference the previous folder layout. Main includes the latest release and repository maintenance.

No license has been granted for the original project code. Third-party licenses remain in effect. Please ask the maintainer before redistributing or reusing the code. Check provider terms before using data. Verify prices and adjustments independently.
