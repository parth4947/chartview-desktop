CHARTVIEW  (local viewer for TradingView screener exports)

FIRST TIME
1. Open a command window in this folder.
2. Run:  pip install -r requirements.txt

EVERY DAY (after market close, or on the weekend)
1. Run your screen in TradingView. Export the result to Excel.
2. Put the file in the input folder. The script uses the NEWEST file there.
3. Double-click run.bat. It updates the data, builds the page, starts a small local server and opens
   http://127.0.0.1:8765/ in your browser.
4. Keep the black window open while you work. Close it to stop.

OPEN AGAIN WITHOUT DOWNLOADING (for example after you closed the browser tab or the black window)
  Double-click open.bat. It rebuilds the page from the saved data in a few seconds and opens it.
  If the black window is still open, you can also type http://127.0.0.1:8765/ in the browser.

WHERE THE DATA IS SAVED
  data/prices.sqlite   daily candles of every symbol you ever loaded. Only missing days are downloaded.
  data/flags.json      your colored flags
  Heiken Ashi and EMA values are NOT saved. They are recalculated from the saved candles on every build.
  This takes about 1 second for 100 symbols, and it keeps them correct after a split or bonus.
  You can copy the data folder to back it up.

KEYS IN THE PAGE
  Left / Right arrow   previous or next page          Home / End   first or last page
  D  W  M              daily, weekly, monthly         C   candles      H   Heiken Ashi
  1 2 3 4              EMA 10, 20, 50, 200 on or off  F   show or hide the forming weekly or monthly candle
  V                    switch between Export list and Flagged       /   find a symbol
Click a symbol name to open it in TradingView.

FLAGS (watchlist inside Chartview)
  Click the flag icon next to the symbol name and pick a color. One color per stock. Clear removes it.
  Flags are saved at once in data/flags.json. Flagged stocks stay in the page and keep updating,
  even when they are not in today's export.
  "Flagged" view shows only flagged stocks. The color buttons filter by color.
  "Export flags" downloads a text file. In TradingView: watchlist menu, Import list.
  One section per color (###Red flag, ###Green flag ...). With a color selected it exports only that color.
  Flags work only when the page is opened from run.bat or open.bat (the local server).

EMA
  EMA 10, 20, 50, 200 are calculated on the candles of the chosen timeframe (10 days, 10 weeks, 10 months ...),
  on the real close, from the full history, with the same recursion as TradingView.
  A monthly EMA 200 needs 16 years of data. Younger stocks show a line that is not settled yet, as in TradingView.

OPTIONS
  python chartview.py --no-fetch     rebuild the page from the saved data, no download
  python chartview.py --full         download the full history again for all symbols
  python chartview.py --input FILE   use a specific file
  python chartview.py --workers 2    use fewer parallel downloads if Yahoo blocks you
  python chartview.py --no-serve     only build output/chartview.html (flags cannot be saved)

FIRST RUN AFTER THIS UPDATE
  The history depth grows from 8 to 30 years (needed for EMA 200). The script does one full download. Next runs are small again.

WHEN A SYMBOL FAILS
The page shows an Issues button. Add the right Yahoo symbol to symbol_overrides.csv and run again.

DATA NOTES
- Source: Yahoo Finance (unofficial). Prices are split adjusted and NOT dividend adjusted. This is the TradingView default.
- Chart library: TradingView Lightweight Charts 5.2.1 (Apache 2.0), in the lib folder.
