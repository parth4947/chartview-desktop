#!/usr/bin/env python3
"""
chartview.py  -  local Chartview for TradingView screener exports (v11.1: India and US, Focus view, industries, AVWAP and AVWAP alerts).

What a normal run does (in this order):
  1. Reads the newest file in the input folder (xlsx, csv or txt). It holds symbols like NSE:ADANIENT.
  2. Updates a local SQLite cache of daily OHLCV: only the missing days, in batch downloads, with a split check.
     Once a week the split check compares DEEP_DAYS days (v8), because Yahoo sometimes adjusts a split weeks late.
  3. Removes Yahoo's bogus flat holiday candles, then checks the alerts on finished daily bars.
  4. Builds D, W, M and Q candles. Heiken Ashi, EMA, RSI spread, haDelta and ADR use the FULL history.
  5. Writes output/chartview.html (one file, works offline), backs up the data and starts the local server.
  v9: list files in data\\lists become watchlists. A list named "IDX <name>" becomes an equal-weight index (Indices view).
      Pivot lines (data\\pivots.json, key P or Alt+click) and the tightness ratio ADR(5)/ADR(20) (sort and filter).

Bat files: india_run.bat, india_open.bat, india_backup.bat and us_run.bat, us_open.bat, us_backup.bat.
Usage:
  python chartview.py                  normal run (update cache, build page, back up, serve, open page)
  python chartview.py --no-fetch       no download, no backup: rebuild the page from the cache (the open bat)
  python chartview.py --full           download the full history again for every symbol
  python chartview.py --input FILE     use a specific input file
  python chartview.py --no-open        do not open the browser
  python chartview.py --no-serve       only build the page, no local server
  python chartview.py --port N         server port (India 8765, US 8766)
  python chartview.py --market us      the US data set: data_us, input_us, output_us
  python chartview.py --backup         back up the data now.  --restore: restore the newest backup (new PC)
  python chartview.py --audit SYMBOL   RSI spread of one stock with and without price adjustments
"""
import argparse
import csv
import gzip
import json
import math
import re
import shutil
import sqlite3
import sys
import threading
import time
import webbrowser
from bisect import bisect_left, bisect_right
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

# ----------------------------------------------------------------------------
# Settings (change here)
# ----------------------------------------------------------------------------
CANDLES = 52          # default candles per chart
CANDLES_TF = {"D": 80, "W": 60, "M": 52, "Q": 52}   # candles shown per timeframe (126 daily candles = about 6 months)
HISTORY_YEARS = 30    # download depth. HA and EMA 200 (monthly) need a long history to settle
RSI_FAST, RSI_SLOW = 5, 14   # RSI spread lengths (same for the higher-timeframe rail)
ADR_LEN = 20           # days for ADR% (daily real prices): 100 * (average of high/low over ADR_LEN days - 1)
EMAS = (10, 20, 50, 200)   # EMA lengths, computed on each timeframe's own candles
COLORS = ("red", "orange", "yellow", "green", "blue", "purple")   # flag colors
PORT = 8765
OVERLAP_DAYS = 14     # every update re-downloads this many days to detect splits and bonus issues
SPLIT_TOL = 0.005     # if an old close changes by more than 0.5 percent, rebuild that symbol
STALE_DAYS = 7        # a symbol this many days behind the newest data is reported as stale
MAX_LISTS = 60        # custom watchlists (v3)
NAME_MAX = 40         # longest watchlist name
MAX_SYMS = 5000       # most symbols in one watchlist
WORKERS = 4           # parallel downloads. Lower this if Yahoo blocks you
BATCH = 60            # v5: symbols per yfinance batch call in the daily update (50 to 70 works well)
VOL_SMAS = (10, 20, 50)   # v5: volume SMA lengths. The page picks one for the volume colors and the SMA line
HI_LEN = 252          # v5: daily bars for the 52-week high
HD_SMA = 3            # v7: haDelta smoothing length (Valcu default)
HOLIDAY_SHARE = 0.8   # v7: a date is an exchange holiday when this share of the stocks shows a flat candle
HOLIDAY_MIN = 30      # v7: ... and at least this many stocks have a bar on that date
FLAT_SQL = "o = h AND h = l AND l = c"   # v7: SQL for a flat candle
PERF_LAGS = (5, 21, 63, 126, 252)   # v5: trading days for the 1W, 1M, 3M, 6M, 1Y change (sort menu)
DEEP_DAYS = 120       # v8: once a week the split check compares this many days (Yahoo sometimes adjusts a split weeks late)
DEEP_EVERY = 7        # v8: days between two deep split checks (date kept in meta "deep_check")
ADJ_MIN = 0.4         # v8: a price_adjustments.csv line is applied only while the raw prices still show 40 percent of its gap
TIGHT_LEN = 5         # v9: fast length of the tightness ratio ADR(TIGHT_LEN) / ADR(ADR_LEN). Below 1 = ranges contracting
IDX_PREFIX = "IDX "   # v9: a watchlist whose name starts with this becomes an equal-weight index
IDX_MIN = 3           # v9: an index needs at least this many members with data. It starts when half of them trade
PIVOTS_PER = 3        # v9: pivot lines per stock
MAX_PIVOTS = 2000     # v9: pivot lines in total

ROOT = Path(__file__).resolve().parent     # this version folder (code only)
REPO = ROOT.parent                         # repo folder: shared by all versions
INPUT_DIR = REPO / "input"                 # TradingView exports
DATA_DIR = REPO / "data"                   # prices.sqlite, flags.json, symbol_overrides.csv (not in git)
OUT_DIR = ROOT / "output"
DB = DATA_DIR / "prices.sqlite"
OVERRIDES = DATA_DIR / "symbol_overrides.csv"
OVERRIDES_OLD = ROOT / "symbol_overrides.csv"   # fallback for older setups (India only, see set_market)
CONFIG = REPO / "config.json"              # optional: {"backup_dir": "G:/My Drive/ChartviewBackup", "backup_keep": 5}
TEMPLATE = ROOT / "template.html"
LIB = ROOT / "lib" / "lightweight-charts.standalone.production.js"
OUT_HTML = OUT_DIR / "chartview.html"
FLAGS = DATA_DIR / "flags.json"
ALERTS = DATA_DIR / "alerts.json"          # v6: alert definitions (saved by the page through the server)
ALERTLOG = DATA_DIR / "alert_log.json"     # v6: triggered alerts and check progress (written at every run)
MAX_ALERTS = 500       # v6: most alerts in total
LOG_KEEP = 400         # v6: seen alert events kept in the log (unseen ones are always kept)
ADJUSTMENTS = DATA_DIR / "price_adjustments.csv"   # v7: manual price adjustments Yahoo does not make (demergers, rights issues)
CLIFF_DROP = 0.30      # v7: a one-day fall of this size or more is flagged as a possible unadjusted corporate action
CLIFF_YEARS = 6        # v7: how far back the check looks
WATCH = DATA_DIR / "watchlists.json"       # v3: custom watchlists (permanent, independent of the input file)
PIVOTS = DATA_DIR / "pivots.json"          # v9: pivot lines (saved by the page through the server)
LISTS_DIR = DATA_DIR / "lists"             # v9: list files (csv, txt, xlsx). Each one becomes a watchlist named after the file
IND_FILES = ("industries.xlsx", "industries.csv")   # v10.2: industry master file in the data folder (columns Industry, Symbol)
IND_GROUPS = "industry_groups.csv"                  # v10.2: TradingView industry -> short name, in the data folder
IND_PREFIX = "IDX:IND_"                             # v10.2: symbol of an industry index (built like an IDX index, never downloaded)
AVWAPS = DATA_DIR / "avwaps.json"                   # v12: AVWAP anchors (saved by the page through the server)
AV_PER = 3            # v12: AVWAP lines per stock
MAX_AVWAPS = 2000     # v12: AVWAP lines in total
AV_SRC = "ohlc4"      # v12: price of each day in the AVWAP: "ohlc4" = (O+H+L+C)/4 (Brian Shannon), "hlc3" = (H+L+C)/3
IDX_FRAMES = {}       # v12: index frames of this run, for AVWAP requests on an index
MARKET = ""                                # v4: "" = India (data, input, output). "us" = data_us, input_us, output_us


def set_market(m):
    """v8: point every market path at one data set. "" = India (data, input, output). Any other name, for example "us",
    uses data_<m>, input_<m>, output_<m>. Every path that depends on the market is set here and nowhere else."""
    global MARKET, INPUT_DIR, DATA_DIR, OUT_DIR, OUT_HTML, DB, OVERRIDES, OVERRIDES_OLD, FLAGS, WATCH, ALERTS, ALERTLOG, ADJUSTMENTS
    global PIVOTS, LISTS_DIR, AVWAPS
    sfx = "_" + m if m else ""
    MARKET = m
    INPUT_DIR, DATA_DIR, OUT_DIR = REPO / ("input" + sfx), REPO / ("data" + sfx), ROOT / ("output" + sfx)
    OUT_HTML, DB = OUT_DIR / "chartview.html", DATA_DIR / "prices.sqlite"
    OVERRIDES = DATA_DIR / "symbol_overrides.csv"
    OVERRIDES_OLD = None if m else ROOT / "symbol_overrides.csv"    # the old fallback file in the version folder is India's
    FLAGS, WATCH = DATA_DIR / "flags.json", DATA_DIR / "watchlists.json"
    ALERTS, ALERTLOG = DATA_DIR / "alerts.json", DATA_DIR / "alert_log.json"
    ADJUSTMENTS = DATA_DIR / "price_adjustments.csv"
    PIVOTS, LISTS_DIR = DATA_DIR / "pivots.json", DATA_DIR / "lists"
    AVWAPS = DATA_DIR / "avwaps.json"            # v12


def bat(kind):
    """v8: the name of your bat file for this market, for example india_open.bat or us_open.bat."""
    return "%s_%s.bat" % (MARKET or "india", kind)


# ----------------------------------------------------------------------------
# 1. Input
# ----------------------------------------------------------------------------
SYM_RE = re.compile(r"^(?:([A-Z]+):)?([A-Z0-9&_\-\.]+)$")


def newest_input():
    files = [p for p in INPUT_DIR.glob("*")
             if p.suffix.lower() in (".xlsx", ".xlsm", ".xls", ".csv", ".txt") and not p.name.startswith("~$")]
    if not files:
        sys.exit("No input file found. Put your TradingView export in: %s" % INPUT_DIR)
    return max(files, key=lambda p: p.stat().st_mtime)


def read_symbols(path):
    """Return a list of 'EXCH:NAME' strings in file order. Handles files with or without a header."""
    suf = path.suffix.lower()
    if suf in (".xlsx", ".xlsm", ".xls"):
        raw = pd.read_excel(path, header=None, dtype=str).fillna("")
        rows = raw.values.tolist()
    elif suf == ".csv":
        with open(path, newline="", encoding="utf-8-sig") as f:
            rows = [r for r in csv.reader(f) if r]
    else:
        text = path.read_text(encoding="utf-8-sig")
        rows = [[t] for t in re.split(r"[,\r\n]+", text) if t.strip() and not t.strip().startswith("#")]

    col, exch_col, start = 0, None, 0
    if rows:
        head = [str(c).strip().lower() for c in rows[0]]
        for name in ("symbol", "symbols", "ticker"):
            if name in head:
                col, start = head.index(name), 1
                break
        if "exchange" in head:
            exch_col = head.index("exchange")

    out, seen = [], set()
    for r in rows[start:]:
        if col >= len(r):
            continue
        m = SYM_RE.match(str(r[col]).strip().upper())
        if not m:
            continue
        ex, name = m.group(1), m.group(2)
        if not ex:
            ex = str(r[exch_col]).strip().upper() if exch_col is not None and exch_col < len(r) and r[exch_col] else "NSE"
        tv = "%s:%s" % (ex, name)
        if tv not in seen:
            seen.add(tv)
            out.append(tv)
    return out


def read_overrides():
    """symbol_overrides.csv has two columns: tradingview symbol, yahoo symbol."""
    ov = {}
    src = OVERRIDES if OVERRIDES.exists() or OVERRIDES_OLD is None else OVERRIDES_OLD   # v8: no India fallback for the US
    if src.exists():
        with open(src, newline="", encoding="utf-8-sig") as f:
            for r in csv.reader(f):
                if len(r) >= 2 and ":" in r[0] and not r[0].startswith("#"):
                    ov[r[0].strip().upper()] = r[1].strip()
    return ov


US_EXCHANGES = ("NASDAQ", "NYSE", "AMEX", "NYSEARCA", "ARCA", "BATS", "CBOE")


def candidates(tv, overrides):
    """Yahoo tickers to try, in order."""
    if tv in overrides:
        return [overrides[tv]]
    ex, name = tv.split(":", 1)
    if ex in US_EXCHANGES:      # US stocks: plain ticker. Class shares use "-" on Yahoo (BRK.B -> BRK-B)
        return [name] + ([name.replace(".", "-")] if "." in name else [])
    variants = [name]
    if "_" in name:
        variants += [name.replace("_", "&"), name.replace("_", "-")]
    first, second = (".BO", ".NS") if ex == "BSE" else (".NS", ".BO")
    return [v + first for v in variants] + [v + second for v in variants]


# ----------------------------------------------------------------------------
# 2. Cache and download
# ----------------------------------------------------------------------------
def open_db():
    DATA_DIR.mkdir(exist_ok=True)
    con = sqlite3.connect(str(DB))
    con.execute("CREATE TABLE IF NOT EXISTS daily(sym TEXT, d TEXT, o REAL, h REAL, l REAL, c REAL, v REAL, "
                "PRIMARY KEY(sym, d))")
    con.execute("CREATE TABLE IF NOT EXISTS symbols(tv TEXT PRIMARY KEY, yf TEXT, updated TEXT)")
    con.execute("CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)")
    con.commit()
    return con


def normalize(df):
    """Clean a Yahoo frame. Columns become o,h,l,c,v. Index becomes plain dates."""
    cols = ["o", "h", "l", "c", "v"]
    if df is None or len(df) == 0:
        return pd.DataFrame(columns=cols, index=pd.DatetimeIndex([]))
    d = df[["Open", "High", "Low", "Close", "Volume"]].copy()
    d.columns = cols
    idx = pd.to_datetime(d.index)
    if idx.tz is not None:
        idx = idx.tz_localize(None)
    d.index = idx.normalize()
    d = d[~d.index.duplicated(keep="last")].sort_index()
    d = d.dropna(subset=["o", "h", "l", "c"])
    d = d[(d[["o", "h", "l", "c"]] > 0).all(axis=1)]
    d["v"] = d["v"].fillna(0)
    d["h"] = d[["o", "h", "l", "c"]].max(axis=1)
    d["l"] = d[["o", "h", "l", "c"]].min(axis=1)
    return d


def fetch_yahoo(yf_sym, start):
    """Download daily candles from Yahoo. auto_adjust=False keeps split-adjusted prices
    WITHOUT dividend adjustment. This is the same basis as TradingView's default."""
    import yfinance as yf
    df = yf.Ticker(yf_sym).history(start=start.isoformat(), auto_adjust=False, actions=False)
    return normalize(df)


def retry(fn, tries=3, base=1.5):
    last = None
    for i in range(tries):
        try:
            return fn()
        except Exception as e:  # network, rate limit, parse error
            last = e
            if i < tries - 1:
                time.sleep(base * (2 ** i))
    raise last


def adjusted_mismatch(tail, new):
    """True if old cached closes differ from fresh closes. This means a split or bonus happened."""
    common = tail.index.intersection(new.index)
    common = common[common < tail.index[-1]]   # the newest cached day may have been a partial day
    if len(common) == 0:
        return False
    a, b = tail.loc[common, "c"], new.loc[common, "c"]
    return bool(((a - b).abs() / a).max() > SPLIT_TOL)


def batch_download(names, start):
    """v5: ONE yfinance call for many Yahoo tickers. Returns {ticker: clean frame}.
    Tickers with no data are left out, so the caller can fall back to a single download."""
    import yfinance as yf
    raw = yf.download(names, start=start.isoformat(), group_by="ticker", auto_adjust=False,
                      actions=False, threads=True, progress=False)
    out = {}
    if raw is None or len(raw) == 0:
        return out
    if isinstance(raw.columns, pd.MultiIndex):
        for t in raw.columns.get_level_values(0).unique():
            try:
                d = normalize(raw[t])
            except Exception:
                continue
            if len(d):
                out[t] = d
    elif len(names) == 1:                 # older yfinance versions return flat columns for one ticker
        d = normalize(raw)
        if len(d):
            out[names[0]] = d
    return out


def prefetch(jobs):
    """v5: download the incremental updates in batches. A job that gets data receives job["pre"].
    A job without "pre" (ticker not mapped yet, missing in the batch, or the whole batch failed)
    uses the single download in process(). The split check in process() is unchanged."""
    todo = [j for j in jobs if j["known"] and not j["full"] and j["tail"] is not None and len(j["tail"])]
    if not todo:
        return
    todo.sort(key=lambda j: j["tail"].index[-1])    # similar cache dates together. The oldest one sets the batch start date
    nb, got_n = (len(todo) + BATCH - 1) // BATCH, 0
    for b in range(nb):
        chunk = todo[b * BATCH:(b + 1) * BATCH]
        start = chunk[0]["tail"].index[-1].date() - timedelta(days=max(j["overlap"] for j in chunk))   # v8: DEEP_DAYS in a deep check
        names = list(dict.fromkeys(j["known"] for j in chunk))
        try:
            got = retry(lambda: batch_download(names, start), tries=2)
        except Exception as e:
            print("Batch %d/%d failed (%s). These symbols use single downloads." % (b + 1, nb, str(e)[:80]))
            continue
        for j in chunk:
            if j["known"] in got:
                j["pre"] = got[j["known"]]
                got_n += 1
        print("Batch %d/%d: %d of %d tickers received" % (b + 1, nb, sum(1 for n in names if n in got), len(names)))
    print("Batch download: %d of %d symbols done in %d calls. The rest use single downloads." % (got_n, len(todo), nb))


def process(job):
    """Runs in a worker thread. No database access here."""
    if job.get("pre") is None:
        time.sleep(0.15)                  # v5: no pause needed when the batch already delivered the data
    tv, tail, known = job["tv"], job["tail"], job["known"]
    start_full = date.today() - timedelta(days=365 * HISTORY_YEARS)
    have_cache = tail is not None and len(tail) > 0 and not job["full"]
    res = {"tv": tv, "yf": known, "df": None, "replace": bool(job["full"]), "note": "", "error": None}

    cands = [known] if (have_cache and known) else ([known] if known else []) + \
        [c for c in job["cands"] if c != known]
    for yfs in cands:
        try:
            if have_cache:
                if job.get("pre") is not None and yfs == known:
                    df = job["pre"]                          # v5: from the batch download
                else:
                    start = tail.index[-1].date() - timedelta(days=job["overlap"])   # v8: DEEP_DAYS in a deep check
                    df = retry(lambda: fetch_yahoo(yfs, start))
            else:
                df = retry(lambda: fetch_yahoo(yfs, start_full))
        except Exception as e:
            res["error"] = str(e)[:160]
            continue
        if df is None or len(df) == 0:
            res["error"] = "no data returned"
            continue
        res["yf"], res["error"] = yfs, None
        if have_cache and adjusted_mismatch(tail, df):
            try:
                full = retry(lambda: fetch_yahoo(yfs, start_full))
                if len(full) > 0:
                    df, res["replace"] = full, True
                    res["note"] = "history rebuilt (split or bonus detected)"
            except Exception as e:
                res["note"] = "split suspected, rebuild failed: %s" % str(e)[:80]
        if have_cache and not res["replace"]:     # v8: a deep check downloads more days for the comparison. Only the usual overlap is stored.
            df = df[df.index >= pd.Timestamp(tail.index[-1].date() - timedelta(days=OVERLAP_DAYS))]
        if not have_cache and not res["note"]:
            base = tv.split(":", 1)[1]
            if yfs not in (base + ".NS", base + ".BO"):
                res["note"] = "mapped to %s" % yfs
            elif tv.startswith("NSE:") and yfs.endswith(".BO"):
                res["note"] = "NSE ticker not found, using BSE data (%s)" % yfs
            elif tv.startswith("BSE:") and yfs.endswith(".NS"):
                res["note"] = "BSE ticker not found, using NSE data (%s)" % yfs
        res["df"] = df
        res["fresh"] = not have_cache or res["replace"]    # v8: the whole history was stored: clean_holidays() cleans all of it
        return res
    return res


def update_cache(con, symbols, overrides, full, workers):
    jobs = []
    last = con.execute("SELECT v FROM meta WHERE k='deep_check'").fetchone()      # v8: weekly deep split check
    deep = not full and (last is None or (date.today() - date.fromisoformat(last[0])).days >= DEEP_EVERY)
    overlap, keep = (DEEP_DAYS, DEEP_DAYS) if deep else (OVERLAP_DAYS, 15)
    if deep:
        print("Deep split check: the last %d days are compared with Yahoo (once every %d days)." % (DEEP_DAYS, DEEP_EVERY))
    row = con.execute("SELECT v FROM meta WHERE k='clean_full'").fetchone()
    pend = set(json.loads(row[0])) if row else set()     # v8: symbols whose WHOLE history clean_holidays() must clean
    for tv in symbols:
        row = con.execute("SELECT yf FROM symbols WHERE tv=?", (tv,)).fetchone()
        known = row[0] if row else None
        tail = pd.read_sql_query("SELECT d,o,h,l,c,v FROM daily WHERE sym=? ORDER BY d DESC LIMIT ?",
                                 con, params=(tv, keep))
        if len(tail):
            tail.index = pd.to_datetime(tail.pop("d"))
            tail = tail.sort_index()
        else:
            tail = None
        jobs.append({"tv": tv, "tail": tail, "known": known, "cands": candidates(tv, overrides), "full": full, "overlap": overlap})

    if not full:
        prefetch(jobs)                    # v5: one yfinance call per batch instead of one call per symbol
    issues, n_ok, n_fail = [], 0, 0
    with ThreadPoolExecutor(max_workers=workers) as ex:
        for i, res in enumerate(ex.map(process, jobs), 1):
            tv, df = res["tv"], res["df"]
            if df is None:
                n_fail += 1
                had = con.execute("SELECT COUNT(*) FROM daily WHERE sym=?", (tv,)).fetchone()[0]
                msg = "download failed (%s)" % (res["error"] or "unknown")
                issues.append({"tv": tv, "kind": "failed" if had else "unmapped",
                               "msg": msg + (", showing cached data" if had else ", no data at all")})
                print("[%3d/%d] %-18s FAILED  %s" % (i, len(jobs), tv, msg))
                continue
            if res["replace"]:
                con.execute("DELETE FROM daily WHERE sym=?", (tv,))
            before = con.execute("SELECT COUNT(*) FROM daily WHERE sym=?", (tv,)).fetchone()[0]
            con.executemany(
                "INSERT OR REPLACE INTO daily VALUES (?,?,?,?,?,?,?)",
                [(tv, d.strftime("%Y-%m-%d"), float(r.o), float(r.h), float(r.l), float(r.c), float(r.v))
                 for d, r in df.iterrows()])
            con.execute("INSERT OR REPLACE INTO symbols VALUES (?,?,?)",
                        (tv, res["yf"], datetime.now().strftime("%Y-%m-%d %H:%M")))
            if res.get("fresh"):                   # v8: in the same commit, so a crash cannot skip the clean-up
                pend.add(tv)
                con.execute("INSERT OR REPLACE INTO meta VALUES ('clean_full', ?)", (json.dumps(sorted(pend)),))
            con.commit()
            after = con.execute("SELECT COUNT(*) FROM daily WHERE sym=?", (tv,)).fetchone()[0]
            n_ok += 1
            if res["note"]:
                issues.append({"tv": tv, "kind": "note", "msg": res["note"]})
            print("[%3d/%d] %-18s ok  %-16s +%d rows  %s" % (i, len(jobs), tv, res["yf"], after - before, res["note"]))
    print("Download finished: %d ok, %d failed." % (n_ok, n_fail))
    if deep or full:                           # a full download is as fresh as a deep check
        con.execute("INSERT OR REPLACE INTO meta VALUES ('deep_check', ?)", (date.today().isoformat(),))
        con.commit()
    return issues


# ----------------------------------------------------------------------------
# 3. Resample and Heiken Ashi
# ----------------------------------------------------------------------------
PERIOD_FREQ = {"W": "W-SUN", "M": "M", "Q": "Q"}     # v8: weekly = Monday to Sunday, monthly and quarterly = calendar


def period_rows(index, tf):
    """v8: ONE grouping of a sorted daily index into W, M or Q periods. resample(), adr_by_bar() and the alerts all use it.
    Returns (period of each row, row number of the first row of each period, row number of the last row of each period)."""
    key = index.to_period(PERIOD_FREQ[tf])
    a = key.asi8
    st = np.r_[0, np.nonzero(a[1:] != a[:-1])[0] + 1]
    return key, st, np.r_[st[1:], len(a)] - 1


def period_end(p, tf):
    """v8: the last business day (Monday to Friday) of period p. Exchange holidays are not known here.
    A month that ends on a Saturday or Sunday ends on its last Friday, so on that weekend the month is already finished."""
    end = (p.start_time + pd.Timedelta(days=4)) if tf == "W" else p.end_time.normalize()
    while end.weekday() > 4:
        end -= pd.Timedelta(days=1)
    return end.date()


def resample(df, tf, today):
    """Return (frame, forming_flag). The bar time is the first trading day of the period.
    v8: numpy reduceat on period_rows() (same numbers as the pandas groupby of v7, about 6 times faster).
    The bar is forming while today is not past the last business day of the period and the data has not reached that day.
    (v7 used the calendar end, so a finished month still counted as forming on the weekend after it.)"""
    last_date = df.index[-1].date()
    if tf == "D":
        return df, False
    if tf not in PERIOD_FREQ:
        raise ValueError(f"Unsupported timeframe: {tf}")
    key, st, en = period_rows(df.index, tf)
    o, h, l, c, v = (df[k].values for k in ("o", "h", "l", "c", "v"))
    out = pd.DataFrame({"o": o[st], "h": np.maximum.reduceat(h, st), "l": np.minimum.reduceat(l, st), "c": c[en],
                        "v": np.add.reduceat(v, st)}, index=pd.DatetimeIndex(df.index[st]).rename(None))
    end = period_end(key[-1], tf)
    forming = (today <= end) and (last_date < end)
    return out, forming


def heiken_ashi(o, h, l, c):
    """HA close = (O+H+L+C)/4. HA open = (previous HA open + previous HA close)/2.
    This is a recursive filter. The start error halves on every bar, so we run it on the full history."""
    n = len(o)
    hc = (o + h + l + c) / 4.0
    ho = np.empty(n)
    ho[0] = (o[0] + c[0]) / 2.0
    for i in range(1, n):
        ho[i] = (ho[i - 1] + hc[i - 1]) / 2.0
    hh = np.maximum.reduce([h, ho, hc])
    hl = np.minimum.reduce([l, ho, hc])
    return ho, hh, hl, hc


def pack(frame, with_ha, cnt=CANDLES, ha=None):
    """Convert the last cnt+1 rows to compact lists. The spare row gives the first shown candle its Chg%."""
    f = frame.iloc[-(cnt + 1):]
    t = [d.strftime("%Y-%m-%d") for d in f.index]
    if with_ha:
        a = np.round(np.column_stack(ha if ha is not None else f_ha_cols(frame))[-(cnt + 1):], 2)
    else:
        a = np.round(f[["o", "h", "l", "c"]].values.astype(float), 2)
    return [[t[i]] + a[i].tolist() for i in range(len(t))]


def f_ha_cols(frame):
    return heiken_ashi(frame["o"].values.astype(float), frame["h"].values.astype(float),
                       frame["l"].values.astype(float), frame["c"].values.astype(float))


def pack_ema(frame, cnt=CANDLES):
    """EMA on the full history of this timeframe (same recursion as TradingView), last CANDLES+1 values."""
    c = frame["c"].astype(float)
    return {str(n): np.round(c.ewm(span=n, adjust=False).mean().values[-(cnt + 1):], 2).tolist() for n in EMAS}


def rsi(close, n):
    """Pine ta.rsi: Wilder RMA of gains and losses, seeded with the SMA of the first n changes."""
    c = np.asarray(close, float)
    out = np.full(len(c), np.nan)
    if len(c) <= n:
        return out
    d = np.diff(c)
    up, dn = np.maximum(d, 0.0), np.maximum(-d, 0.0)

    def rma(x):
        y = x[n - 1:].copy()
        y[0] = x[:n].mean()
        return pd.Series(y).ewm(alpha=1.0 / n, adjust=False).mean().values

    u, w = rma(up), rma(dn)
    with np.errstate(divide="ignore", invalid="ignore"):
        out[n:] = np.where(w == 0, 100.0, np.where(u == 0, 0.0, 100.0 - 100.0 / (1.0 + u / w)))
    return out


def spread(close):
    """RSI spread = RSI(5) - RSI(14), always on the REAL closes of the timeframe (never Heiken Ashi)."""
    return rsi(close, RSI_FAST) - rsi(close, RSI_SLOW)


def rail_codes(htf_spread, htf_periods, ltf_keys):
    """State of the higher-timeframe spread for each lower-timeframe bar: 1 above zero, -1 at or below, 0 unknown.
    Like request.security with lookahead on: every bar takes the value of the HTF bar that contains it."""
    v = pd.Series(htf_spread, index=htf_periods).reindex(ltf_keys).values
    return np.where(np.isnan(v), 0, np.where(v > 0, 1, -1)).astype(int)


def adr_by_bar(df, tf, n=ADR_LEN):
    """ADR% from the DAILY real prices: 100 * (SMA(high / low, n) - 1). One value per bar of the timeframe:
    the value on the last trading day of that bar (D: that day). v9: the length n is a parameter (default ADR_LEN)."""
    adr = 100 * ((df["h"] / df["l"].replace(0, np.nan)).rolling(n).mean() - 1)
    adr = adr.replace([np.inf, -np.inf], np.nan)
    if tf == "D":
        return adr.values
    return adr.values[period_rows(df.index, tf)[2]]     # v8: the last row of each period (same grouping as resample)


def tight_by_bar(df, tf):
    """v9: tightness ratio ADR(TIGHT_LEN) / ADR(ADR_LEN) from the DAILY real prices, one value per bar like adr_by_bar().
    Below 1: the last TIGHT_LEN days moved less than the last ADR_LEN days (ranges contracting). 0.5 = half the usual range."""
    a, b = adr_by_bar(df, tf, TIGHT_LEN), adr_by_bar(df, tf)
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where(b > 0, a / b, np.nan)


def tail_list(a, nd=2, cnt=CANDLES):
    a = np.asarray(a, float)[-(cnt + 1):]
    return [None if np.isnan(x) else round(float(x), nd) for x in a]


def inside_str(h, l, cnt):
    """v5: inside bar = high <= previous high AND low >= previous low. Works on the full series.
    Returns a string of 0 and 1, one char per row of the last cnt+1 rows (the same rows as pack).
    The first bar of a history is never inside."""
    h, l = np.asarray(h, float), np.asarray(l, float)
    ib = np.zeros(len(h), dtype=bool)
    ib[1:] = (h[1:] <= h[:-1]) & (l[1:] >= l[:-1])
    return "".join("1" if x else "0" for x in ib[-(cnt + 1):])


def tail_sig(a, cnt=CANDLES):
    """v7: the last cnt+1 values with 6 significant digits. haDelta of a cheap stock is a tiny number, so fixed decimals would hurt."""
    a = np.asarray(a, float)[-(cnt + 1):]
    return [None if np.isnan(x) else float("%.6g" % x) for x in a]


def hadelta(ha):
    """v7: haDelta (Dan Valcu) = Heiken Ashi close minus Heiken Ashi open, and its SMA over HD_SMA bars.
    Built ONLY from Heiken Ashi values of the timeframe, whatever chart type the page shows.
    ha is the (ho, hh, hl, hc) tuple of f_ha_cols(). Same maths as the Pine script (HA open = (previous HA open + previous HA close) / 2)."""
    d = np.asarray(ha[3], float) - np.asarray(ha[0], float)
    return d, pd.Series(d).rolling(HD_SMA).mean().values


def clean_holidays(con, recent_days=45):
    """v7: Yahoo sends a bogus FLAT candle (open = high = low = close) for exchange holidays and for days without any trade.
    It is not a session. It adds a zero change to the daily RSI, EMA, ADR and Heiken Ashi, so the recent values drift from TradingView.
    Rule A: a flat bar with zero volume is deleted.
    Rule B: on a date where at least HOLIDAY_SHARE of the stocks show a flat bar (and at least HOLIDAY_MIN stocks have a bar) the
            exchange was closed. The flat bars of that date are deleted, whatever their volume.
    First run on a database: the whole history (one time, remembered in PRAGMA user_version). Later runs: the last recent_days.
    v8: a symbol whose WHOLE history was stored in this run (a new symbol, a split rebuild, --full) is listed in meta "clean_full"
    by update_cache(). Its whole history is cleaned too (_clean_fresh). When half of the symbols or more are on that list (--full),
    the whole database is cleaned again, as in the first run.
    Weekly and monthly bars keep their closes, because the flat bar copies the previous close. Returns the number of deleted rows."""
    first = con.execute("PRAGMA user_version").fetchone()[0] < 1
    row = con.execute("SELECT v FROM meta WHERE k = 'clean_full'").fetchone()
    fresh = set(json.loads(row[0])) if row else set()
    syms = [r[0] for r in con.execute("SELECT tv FROM symbols")]
    deleted = 0
    if first or len(fresh) >= max(1, 0.5 * len(syms)):
        hol = [d for d, n, f in con.execute("SELECT d, COUNT(*), SUM(%s) FROM daily GROUP BY d" % FLAT_SQL)
               if n >= HOLIDAY_MIN and f >= HOLIDAY_SHARE * n]
        deleted += con.execute("DELETE FROM daily WHERE v = 0 AND " + FLAT_SQL).rowcount
        for i in range(0, len(hol), 400):
            part = hol[i:i + 400]
            deleted += con.execute("DELETE FROM daily WHERE %s AND d IN (%s)" % (FLAT_SQL, ",".join("?" * len(part))), part).rowcount
        con.execute("PRAGMA user_version = 1")
    else:
        since = (date.today() - timedelta(days=recent_days)).isoformat()
        tally = {}
        for s in syms:                                   # one stock at a time: uses the (sym, d) index, so it stays fast
            for d, f in con.execute("SELECT d, (%s) FROM daily WHERE sym = ? AND d >= ?" % FLAT_SQL, (s, since)):
                t = tally.setdefault(d, [0, 0])
                t[0] += 1
                t[1] += 1 if f else 0
        hol = [d for d, (n, f) in tally.items() if n >= HOLIDAY_MIN and f >= HOLIDAY_SHARE * n]
        for s in syms:
            deleted += con.execute("DELETE FROM daily WHERE sym = ? AND d >= ? AND v = 0 AND " + FLAT_SQL, (s, since)).rowcount
            if hol:
                deleted += con.execute("DELETE FROM daily WHERE sym = ? AND %s AND d IN (%s)" % (FLAT_SQL, ",".join("?" * len(hol))),
                                       [s] + hol).rowcount
        if fresh:
            deleted += _clean_fresh(con, sorted(fresh), syms)
    con.execute("DELETE FROM meta WHERE k = 'clean_full'")
    con.commit()
    return deleted


def _clean_fresh(con, fresh, syms):
    """v8: clean the WHOLE history of the symbols in fresh. Rule A as always (flat bar with zero volume).
    Rule B against the other stocks, which are already clean: a flat bar of a fresh symbol is deleted on a date where at least
    HOLIDAY_MIN other stocks were listed (first bar on or before that date, last bar on or after it) and fewer than
    (1 - HOLIDAY_SHARE) of them traded (a bar that is not flat). On a real holiday they mostly have no bar at all."""
    deleted, cands = 0, set()
    for s in fresh:
        deleted += con.execute("DELETE FROM daily WHERE sym = ? AND v = 0 AND " + FLAT_SQL, (s,)).rowcount
        cands.update(d for (d,) in con.execute("SELECT d FROM daily WHERE sym = ? AND " + FLAT_SQL, (s,)))
    if not cands:
        return deleted
    cl, fs = sorted(cands), set(fresh)
    listed, traded = dict.fromkeys(cl, 0), dict.fromkeys(cl, 0)
    for s in syms:
        if s in fs:
            continue
        lo, hi = con.execute("SELECT MIN(d), MAX(d) FROM daily WHERE sym = ?", (s,)).fetchone()
        if lo is None:
            continue
        for d in cl[bisect_left(cl, lo):bisect_right(cl, hi)]:
            listed[d] += 1
        for i in range(0, len(cl), 400):
            part = cl[i:i + 400]
            for d, f in con.execute("SELECT d, (%s) FROM daily WHERE sym = ? AND d IN (%s)" % (FLAT_SQL, ",".join("?" * len(part))), [s] + part):
                if not f:
                    traded[d] += 1
    hol = [d for d in cl if listed[d] >= HOLIDAY_MIN and traded[d] < (1 - HOLIDAY_SHARE) * listed[d]]
    for s in fresh:
        for i in range(0, len(hol), 400):
            part = hol[i:i + 400]
            deleted += con.execute("DELETE FROM daily WHERE sym = ? AND %s AND d IN (%s)" % (FLAT_SQL, ",".join("?" * len(part))),
                                   [s] + part).rowcount
    return deleted


def read_adjustments():
    """v7: manual price adjustments that Yahoo does not make (demergers, rights issues, other corporate actions).
    File data\\price_adjustments.csv, one line per event: TradingView symbol, ex-date (first day at the NEW price level), factor.
    Example:   NSE:RAYMOND,2025-07-15,0.343     (every price BEFORE that date is multiplied by 0.343)
    Lines starting with # and bad lines are ignored. Returns {tv: [(ex-date, factor), ...]}. The database itself is never changed.
    v8: factor 1 marks a checked one-day fall as REAL (TradingView shows the same crash): the cliff check does not report it again.
    v8: a line is applied only while the raw Yahoo prices still show its gap (adjustment_needed)."""
    out = {}
    if ADJUSTMENTS.exists():
        with open(ADJUSTMENTS, newline="", encoding="utf-8-sig") as f:
            for r in csv.reader(f):
                try:
                    tv, ex, fac = r[0].strip().upper(), r[1].strip(), float(r[2])
                except (IndexError, ValueError):
                    continue
                if tv.startswith("#") or not TV_RE.match(tv) or not DATE_RE.match(ex) or not (0.01 <= fac <= 100):
                    continue
                out.setdefault(tv, []).append((ex, fac))
    return out


def adjustment_needed(df, ex, fac):
    """v8: True while the prices still show the gap of a price_adjustments.csv line at its ex-date: the open or the close of the
    first bar on or after the ex-date, against the previous close, moves at least ADJ_MIN of the way to the factor (log scale).
    False when Yahoo has adjusted the history itself (the line would then adjust twice and leave a false jump up), when the
    date is wrong, or when there is no bar before or after the date."""
    k = int(df.index.searchsorted(pd.Timestamp(ex)))
    if k == 0 or k >= len(df):
        return False
    pc, lf = float(df["c"].iat[k - 1]), math.log(fac)
    return any(math.log(float(x) / pc) / lf >= ADJ_MIN for x in (df["o"].iat[k], df["c"].iat[k]))


def apply_adjustments(df, tv, adj, log=None):
    """v7: multiply the prices before each ex-date by its factor (volume stays as it is). Works on the frame in place.
    v8: factor 1 (a fall checked as real) changes nothing. A line whose gap is gone is skipped (adjustment_needed).
    log, if given, receives (ex-date, factor, applied) for every other line."""
    for ex, fac in adj.get(tv, ()):
        if fac == 1:
            continue
        ok = adjustment_needed(df, ex, fac)
        if log is not None:
            log.append((ex, fac, ok))
        if ok:
            m = df.index < pd.Timestamp(ex)
            df.loc[m, ["o", "h", "l", "c"]] = df.loc[m, ["o", "h", "l", "c"]] * fac
    return df


def find_cliffs(df, years=CLIFF_YEARS):
    """v7: one-day price falls of CLIFF_DROP or more in the last years. NSE price bands stop most stocks at 20 percent a day and an
    F&O stock very rarely falls 30 percent, so such a cliff is nearly always a corporate action that Yahoo did not adjust (demerger, rights issue, special
    dividend). TradingView adjusts for it, Yahoo does not, and the old prices then distort the RSI. US stocks can fall that far on
    news, so there it is only a hint. Returns [(date, percent, factor)]. factor = open of that day / previous close, the price
    level the exchange resumes from. df is the daily frame (after manual adjustments)."""
    if len(df) < 3:
        return []
    c, o = df["c"].values.astype(float), df["o"].values.astype(float)
    ch = c[1:] / c[:-1] - 1
    since = df.index[-1] - pd.Timedelta(days=int(365.25 * years))
    out = []
    for i in np.nonzero(ch <= -CLIFF_DROP)[0]:
        k = i + 1
        if df.index[k] < since:
            continue
        fac = o[k] / c[k - 1]
        if not (0.01 < fac < 1):
            fac = c[k] / c[k - 1]
        out.append((df.index[k].date(), round(float(ch[i]) * 100, 1), round(float(fac), 3)))
    return out


def prepare_prices(df, tv, adj, auto, log=None):
    """v7: the daily frame as every calculation should see it. Manual adjustments first, then the cliff check.
    With auto on (config.json: "auto_adjust": true, India only) the cliffs are adjusted too. Returns (frame, cliffs found).
    v8: a cliff on a date marked as real (factor 1) is not reported and not auto adjusted. log: see apply_adjustments()."""
    df = apply_adjustments(df, tv, adj, log)
    real = {ex for ex, fac in adj.get(tv, ()) if fac == 1}
    found = [x for x in find_cliffs(df) if str(x[0]) not in real]
    if auto:
        for d_, pct, fac in found:
            df = apply_adjustments(df, tv, {tv: [(str(d_), fac)]})
    return df, found


def auto_adjust_on():
    return bool(load_config().get("auto_adjust")) and not MARKET


def drop_flat(df):
    """v7: rule A of clean_holidays() on a frame: a flat bar with zero volume is not a session."""
    return df[~((df["v"] == 0) & (df["o"] == df["h"]) & (df["h"] == df["l"]) & (df["l"] == df["c"]))]


def do_audit(arg):
    """v7:  python chartview.py --audit NSE:STLTECH
    Downloads the full Yahoo history of ONE stock and shows the RSI spread of its last bar (D, W, M) under different price
    treatments, so you can see which one matches the number TradingView shows. Also lists the corporate actions Yahoo knows,
    big one-day moves and the recent month-end closes, to compare with the TradingView chart."""
    import yfinance as yf
    tv = arg.strip().upper()
    if ":" not in tv:
        tv = "NSE:" + tv
    con = open_db()
    row = con.execute("SELECT yf FROM symbols WHERE tv = ?", (tv,)).fetchone()
    tickers = [row[0]] if row and row[0] else candidates(tv, read_overrides())
    h, used = None, None
    for t in tickers:
        try:
            x = yf.Ticker(t).history(period="max", auto_adjust=False, actions=True)
        except Exception as e:
            print("  %s: %s" % (t, str(e)[:80]))
            continue
        if x is not None and len(x) > 30:
            h, used = x, t
            break
    if h is None:
        print("No Yahoo data found for %s (tried: %s)." % (tv, ", ".join(tickers)))
        return
    if getattr(h.index, "tz", None) is not None:
        h.index = h.index.tz_localize(None)
    today = date.today()
    adj, auto = read_adjustments(), auto_adjust_on()
    raw = drop_flat(normalize(h))
    ratio = h["Adj Close"] / h["Close"]
    hd = h.copy()
    for col in ("Open", "High", "Low", "Close"):
        hd[col] = h[col] * ratio
    divadj = drop_flat(normalize(hd))
    now_df, found = prepare_prices(raw.copy(), tv, adj, auto)
    variants = [("as Chartview now", now_df)]
    if found and not auto:
        variants.append(("one-day cliffs adjusted", prepare_prices(raw.copy(), tv, adj, True)[0]))
    variants.append(("dividends adjusted (Yahoo Adj Close)", apply_adjustments(divadj.copy(), tv, adj)))
    print("\nAudit %s  (Yahoo %s, %d daily bars, last bar %s)" % (tv, used, len(raw), raw.index[-1].date()))
    print("\nRSI spread of the LAST bar          %8s %8s %8s" % ("D", "W", "M"))
    for name, d in variants:
        sp = {tf: float(spread(resample(d, tf, today)[0]["c"].values.astype(float))[-1]) for tf in ("D", "W", "M")}
        print("  %-34s %8.2f %8.2f %8.2f" % (name, sp["D"], sp["W"], sp["M"]))
    print("\nOpen the 1W and 1M charts on TradingView, read the first number of the 'RSI Spread' legend, and look for the row above that matches.")
    spl = h["Stock Splits"][h["Stock Splits"] > 0] if "Stock Splits" in h else []
    dv = h["Dividends"][h["Dividends"] > 0] if "Dividends" in h else []
    recent = dv[dv.index >= h.index[-1] - pd.DateOffset(years=CLIFF_YEARS)] if len(dv) else dv
    print("\nCorporate actions Yahoo knows: %d split(s)%s; %d dividend(s) in the last %d years%s" % (
        len(spl), "".join("  %s x%g" % (i.date(), v) for i, v in spl.items()), len(recent), CLIFF_YEARS,
        ", total %.2f per share" % recent.sum() if len(recent) else ""))
    c = raw["c"].values.astype(float)
    ch = c[1:] / c[:-1] - 1
    big = sorted(((float(ch[i]), raw.index[i + 1].date()) for i in np.nonzero(np.abs(ch) >= 0.25)[0]), key=lambda t: -abs(t[0]))[:6]
    print("One-day moves of 25 percent or more:%s" % ("  none" if not big else ""))
    for v, d_ in big:
        print("  %s  %+6.1f %%" % (d_, v * 100))
    for d_, pct, fac in found:
        print("  cliff %s (%+.1f %%): if TradingView adjusts this day, the line for data\\price_adjustments.csv is   %s,%s,%.3f" % (d_, pct, tv, d_, fac))
    m_now, m_div = resample(now_df, "M", today)[0]["c"], resample(variants[-1][1], "M", today)[0]["c"]
    print("\nMonth-end closes          Chartview     dividends adjusted   (hover the same months on TradingView)")
    for i in range(max(0, len(m_now) - 14), len(m_now)):
        print("  %s %14.2f %14.2f" % (m_now.index[i].strftime("%Y-%m"), m_now.iloc[i], m_div.iloc[i] if i < len(m_div) else float("nan")))
    print("")


def hi52(df):
    """v5: 52-week high = highest real daily High of the last HI_LEN bars (fewer bars for a young stock).
    Returns (high, percent of the last real close against that high). The percent is 0 or negative."""
    hi = float(df["h"].iloc[-HI_LEN:].max())
    return round(hi, 2), round((float(df["c"].iloc[-1]) / hi - 1) * 100, 2)


def perf_list(c):
    """v5: % change of the real close over PERF_LAGS trading days (1W, 1M, 3M, 6M, 1Y). None if the history is too short."""
    c = np.asarray(c, float)
    return [round((c[-1] / c[-1 - n] - 1) * 100, 2) if len(c) > n else None for n in PERF_LAGS]


# ----------------------------------------------------------------------------
# 3b. Flags (saved in data/flags.json) and the small local server
# ----------------------------------------------------------------------------
TV_RE = re.compile(r"^[A-Z0-9_&\-\.]+:[A-Z0-9_&\-\.]+$")


def read_flags():
    try:
        d = json.loads(FLAGS.read_text(encoding="utf-8"))
        return {k: v for k, v in d.items() if v in COLORS and TV_RE.match(k)}
    except Exception:
        return {}


def write_flags(d):
    DATA_DIR.mkdir(exist_ok=True)
    tmp = FLAGS.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, indent=1), encoding="utf-8")
    tmp.replace(FLAGS)


def clean_watchlists(d):
    """Validate watchlists. Shape: {"lists": [{"name": str, "symbols": ["NSE:AAA", ...]}, ...]}."""
    out, seen = [], set()
    lists = d.get("lists", []) if isinstance(d, dict) else []
    if not isinstance(lists, list):
        lists = []
    for it in lists[:MAX_LISTS]:
        if not isinstance(it, dict):
            continue
        name = re.sub(r"[\x00-\x1f]", "", str(it.get("name", ""))).strip()[:NAME_MAX].strip()
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        syms, have = [], set()
        raw = it.get("symbols", [])
        for t in (raw if isinstance(raw, list) else [])[:MAX_SYMS]:
            if isinstance(t, str) and TV_RE.match(t) and t not in have:
                have.add(t)
                syms.append(t)
        out.append({"name": name, "symbols": syms})
    return {"lists": out}


def read_watchlists():
    try:
        return clean_watchlists(json.loads(WATCH.read_text(encoding="utf-8")))
    except Exception:
        return {"lists": []}


def write_watchlists(d):
    DATA_DIR.mkdir(exist_ok=True)
    if WATCH.exists():                      # one step of undo, in case a bad save ever happens
        try:
            shutil.copy2(WATCH, WATCH.with_suffix(".bak"))
        except OSError:
            pass
    tmp = WATCH.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, indent=1), encoding="utf-8")
    tmp.replace(WATCH)


def watch_symbols():
    return [t for l in read_watchlists()["lists"] for t in l["symbols"]]


# ----------------------------------------------------------------------------
# v6. Alerts: RSI spread crossing 0, close above or below a price level, and (v7) haDelta crossing its SMA 3 or 0
#     Checked at every run on FINISHED daily bars only. Because the check replays the stored history,
#     a cross that happened while Chartview was closed is still found, with its real date.
# ----------------------------------------------------------------------------
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
LOG_LOCK = threading.Lock()


def clean_alerts(d):
    """Validate alert definitions. Shape: {"alerts": [{id, tv, type, tf, dir, level, live, repeat, from, created}]}.
    type: "rsi" (spread crosses 0), "price" (close crosses a level) or "hd" (haDelta crosses its SMA 3 or 0: ref "sma" or "zero").
    v11.1: type "av": close crosses the AVWAP from anchor day "ad" (vid = the AVWAP line it belongs to).
    tf: D, W or M. dir: above or below.
    live: the running (forming) W or M candle counts, checked on every daily close.
    repeat: keep watching after the first trigger. from: last daily bar the page knew. Only later bars can trigger."""
    out, seen = [], set()
    items = d.get("alerts", []) if isinstance(d, dict) else []
    for it in (items if isinstance(items, list) else [])[:MAX_ALERTS]:
        try:
            aid, tv = str(it["id"]), str(it["tv"])
            typ, tf, dr = it["type"], it["tf"], it["dir"]
            if not ID_RE.match(aid) or aid in seen or not TV_RE.match(tv):
                continue
            if typ not in ("rsi", "price", "hd", "av") or tf not in ("D", "W", "M") or dr not in ("above", "below"):
                continue
            level = None
            if typ == "price":
                level = float(it["level"])
                if not math.isfinite(level) or level <= 0:
                    continue
            ref = None
            if typ == "hd":                          # v7: haDelta against its SMA 3, or against the zero line
                ref = it["ref"]
                if ref not in ("sma", "zero"):
                    continue
            ad = str(it.get("ad") or "") if typ == "av" else ""     # v11.1: anchor day of an AVWAP alert
            if typ == "av" and not DATE_RE.match(ad):
                continue
            vid = str(it.get("vid") or "")
            frm = str(it["from"])
            if not DATE_RE.match(frm):
                continue
            cr = str(it.get("created", frm))[:10]
            pid = str(it.get("pid") or "")
            seen.add(aid)
            out.append({"id": aid, "tv": tv, "type": typ, "tf": tf, "dir": dr, "level": level, "ref": ref,
                        "live": bool(it.get("live")) and tf != "D", "repeat": bool(it.get("repeat")),
                        "from": frm, "created": cr if DATE_RE.match(cr) else frm,
                        "pid": pid if ID_RE.match(pid) else None,      # v9: the pivot line this alert belongs to
                        "ad": ad or None, "vid": vid if ID_RE.match(vid) else None})   # v11.1: AVWAP alert
        except (KeyError, TypeError, ValueError):
            continue
    return {"alerts": out}


def read_alerts():
    try:
        return clean_alerts(json.loads(ALERTS.read_text(encoding="utf-8")))
    except Exception:
        return {"alerts": []}


def _write_json(path, obj):
    DATA_DIR.mkdir(exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, indent=1), encoding="utf-8")
    tmp.replace(path)


def write_alerts(d):
    _write_json(ALERTS, d)


def alert_symbols():
    return [a["tv"] for a in read_alerts()["alerts"]]


def clean_pivots(d):
    """v9: validate pivot lines. Shape: {"pivots": [{id, tv, tf, d, lv, created}]}. tf: D, W, M or Q. d: the bar date (first trading
    day of the bar). lv: its real close (v10.1), recomputed from the data at every run (refresh_pivots). At most PIVOTS_PER per stock."""
    out, seen, per = [], set(), {}
    items = d.get("pivots", []) if isinstance(d, dict) else []
    for it in (items if isinstance(items, list) else [])[:MAX_PIVOTS]:
        try:
            pid, tv, tf, dd, lv = str(it["id"]), str(it["tv"]), it["tf"], str(it["d"]), float(it["lv"])
            cr = str(it.get("created", dd))[:10]
        except (KeyError, TypeError, ValueError):
            continue
        if not ID_RE.match(pid) or pid in seen or not TV_RE.match(tv) or tf not in ("D", "W", "M", "Q") or not DATE_RE.match(dd):
            continue
        if not math.isfinite(lv) or lv <= 0 or per.get(tv, 0) >= PIVOTS_PER:
            continue
        seen.add(pid)
        per[tv] = per.get(tv, 0) + 1
        out.append({"id": pid, "tv": tv, "tf": tf, "d": dd, "lv": lv, "created": cr if DATE_RE.match(cr) else dd})
    return {"pivots": out}


def read_pivots():
    try:
        return clean_pivots(json.loads(PIVOTS.read_text(encoding="utf-8")))
    except Exception:
        return {"pivots": []}


def write_pivots(d):
    _write_json(PIVOTS, d)


def clean_avwaps(d):
    """v12: validate AVWAP anchors. Shape: {"avwaps": [{id, tv, d, created}]}. d = the anchor DAY (a daily date). At most AV_PER per stock."""
    out, seen, per = [], set(), {}
    items = d.get("avwaps", []) if isinstance(d, dict) else []
    for it in (items if isinstance(items, list) else [])[:MAX_AVWAPS]:
        try:
            aid, tv, dd = str(it["id"]), str(it["tv"]), str(it["d"])
            cr = str(it.get("created", dd))[:10]
        except (KeyError, TypeError, ValueError):
            continue
        if not ID_RE.match(aid) or aid in seen or not TV_RE.match(tv) or not DATE_RE.match(dd) or per.get(tv, 0) >= AV_PER:
            continue
        seen.add(aid)
        per[tv] = per.get(tv, 0) + 1
        out.append({"id": aid, "tv": tv, "d": dd, "created": cr if DATE_RE.match(cr) else dd})
    return {"avwaps": out}


def read_avwaps():
    try:
        return clean_avwaps(json.loads(AVWAPS.read_text(encoding="utf-8")))
    except Exception:
        return {"avwaps": []}


def write_avwaps(d):
    _write_json(AVWAPS, d)


def avwap_symbols():
    return [a["tv"] for a in read_avwaps()["avwaps"] if not a["tv"].startswith("IDX:")]


def pivot_symbols():
    return [p["tv"] for p in read_pivots()["pivots"]]


def read_alertlog():
    try:
        d = json.loads(ALERTLOG.read_text(encoding="utf-8"))
        ev = [e for e in d.get("events", []) if isinstance(e, dict) and "id" in e]
        st = d.get("state", {})
        return {"events": ev, "state": st if isinstance(st, dict) else {}}
    except Exception:
        return {"events": [], "state": {}}


def write_alertlog(d):
    _write_json(ALERTLOG, d)


def update_alertlog(body):
    """Page requests: {"seen": [event ids]} or {"seen": "all"} marks events as seen. {"purge": true} deletes seen events."""
    with LOG_LOCK:
        lg = read_alertlog()
        s = body.get("seen")
        for e in lg["events"]:
            if s == "all" or (isinstance(s, list) and e["id"] in s):
                e["seen"] = True
        if body.get("purge"):
            lg["events"] = [e for e in lg["events"] if not e.get("seen")]
        write_alertlog(lg)


def alerts_payload():
    lg = read_alertlog()
    ev = sorted(lg["events"], key=lambda e: (str(e.get("date", "")), str(e.get("det", ""))), reverse=True)
    st = {k: {"done": v.get("done"), "upto": v.get("upto")} for k, v in lg["state"].items() if isinstance(v, dict)}
    return {"alerts": read_alerts()["alerts"], "events": ev, "state": st}


def bar_final(d, now=None):
    """True when the daily bar of date d is certainly finished (Yahoo can show an unfinished bar for a while).
    India: after 16:30 IST. Any other market: after 21:30 UTC (after the US close in summer and winter time)."""
    now = now or datetime.now(timezone.utc)
    hh, mm = (21, 30) if MARKET else (11, 0)
    return now >= datetime(d.year, d.month, d.day, hh, mm, tzinfo=timezone.utc)


def _period_info(df, tf):
    """Group the daily rows into weekly (W-SUN) or monthly periods, like resample() (v8: the same period_rows() helper).
    Returns (period number of each daily row, close of each period, last trading day of each period, is each period finished).
    The last period is finished when its last bar is on or after its last business day (period_end). Earlier periods are finished."""
    key, st, en = period_rows(df.index, tf)
    codes = np.repeat(np.arange(len(st)), en - st + 1)
    pclose = df["c"].values.astype(float)[en]
    lastday = df.index.values[en]
    complete = np.ones(len(st), dtype=bool)
    complete[-1] = pd.Timestamp(lastday[-1]).date() >= period_end(key[-1], tf)
    return codes, pclose, lastday, complete


def _hd_points(df, a, since):
    """v7: check points of a haDelta alert, oldest first. Value = haDelta minus its SMA (ref "sma") or haDelta itself (ref "zero").
    Built only from Heiken Ashi values of the alert timeframe. W and M: finished bars only, or the running bar as of every daily
    close (its HA close uses the open, high, low and close so far; its HA open comes from the finished bars before it)."""
    dates = [t.date() for t in df.index]
    val = (lambda d, s: d - s) if a["ref"] == "sma" else (lambda d, s: d)
    if a["tf"] == "D":
        d, s = hadelta(f_ha_cols(df))
        return [(dates[i], val(d[i], s[i])) for i in range(len(d))]
    fr, _ = resample(df, a["tf"], date(2100, 1, 1))
    codes, pclose, lastday, complete = _period_info(df, a["tf"])
    if len(fr) != len(pclose):
        return []
    ha = f_ha_cols(fr)
    d, s = hadelta(ha)
    if not a["live"]:
        return [(pd.Timestamp(lastday[k]).date(), val(d[k], s[k])) for k in range(len(d)) if complete[k]]
    ho, po = ha[0], fr["o"].values.astype(float)
    ph = pd.Series(df["h"].values.astype(float)).groupby(codes).cummax().values
    pl = pd.Series(df["l"].values.astype(float)).groupby(codes).cummin().values
    c = df["c"].values.astype(float)
    i0 = max(0, int(np.searchsorted(df.index.values, np.datetime64(since, "ns"), side="right")) - 1)
    out = []
    for i in range(i0, len(c)):
        k = codes[i]
        di = (po[k] + ph[i] + pl[i] + c[i]) / 4.0 - ho[k]
        si = (d[k - 2] + d[k - 1] + di) / 3.0 if k >= 2 else float("nan")
        out.append((dates[i], val(di, si)))
    return out


def alert_points(df, a, since):
    """Check points of one alert, oldest first: a list of (date, value). Value = RSI spread or close, as it stood at that point.
    df holds FINISHED daily bars only. RSI spread always uses the REAL closes of the timeframe.
      D                        every daily close
      price, W or M, running   every daily close (the running candle closes at the daily close)
      W or M, finished only    the last trading day of each finished week or month
      RSI, W or M, running     every daily close: the weekly or monthly bar so far, ending with that close"""
    c = df["c"].values.astype(float)
    dates = [t.date() for t in df.index]
    if a["type"] == "hd":
        return _hd_points(df, a, since)
    if a["type"] == "av":                              # v11.1: value = close minus the AVWAP from anchor day a["ad"]
        i0 = avwap_anchor(df, "D", a["ad"], "day")
        if i0 is None:
            return []
        av = avwap_daily(df, i0)
        if a["tf"] == "D" or a["live"]:
            return list(zip(dates, c - av))
        _, pclose, lastday, complete = _period_info(df, a["tf"])
        en = period_rows(df.index, a["tf"])[2]
        return [(pd.Timestamp(lastday[k]).date(), pclose[k] - av[en[k]]) for k in range(len(pclose)) if complete[k]]
    if a["type"] == "price" and (a["tf"] == "D" or a["live"]):
        return list(zip(dates, c))
    if a["type"] == "rsi" and a["tf"] == "D":
        return list(zip(dates, spread(c)))
    codes, pclose, lastday, complete = _period_info(df, a["tf"])
    if not a["live"]:
        v = pclose if a["type"] == "price" else spread(pclose)
        return [(pd.Timestamp(lastday[k]).date(), v[k]) for k in range(len(pclose)) if complete[k]]
    i0 = max(0, int(np.searchsorted(df.index.values, np.datetime64(since, "ns"), side="right")) - 1)
    return [(dates[i], spread(np.append(pclose[:codes[i]], c[i]))[-1]) for i in range(i0, len(c))]


def find_events(pts, a, since):
    """Crossings between consecutive check points. Only points after `since` can trigger.
    RSI: above = spread > 0, below = spread <= 0 (the same rule as the green and red line). Price: above = close > level, below = close < level.
    A cross needs a known previous point on the other side. Without one (history too short), nothing triggers."""
    thr = a["level"] if a["type"] == "price" else 0.0
    if a["dir"] == "above":
        test = lambda v: v > thr
    elif a["type"] != "rsi":
        test = lambda v: v < thr
    else:
        test = lambda v: v <= thr
    out, prev = [], None
    for d, v in pts:
        v = float(v)
        if math.isnan(v):
            prev = None
            continue
        if prev is not None and d > since and test(v) and not test(prev):
            out.append((d, v))
        prev = v
    return out


def alert_text(e):
    """One line for the console (and for a later phone message)."""
    run = " (running candle)" if e.get("live") and e["tf"] != "D" else ""
    if e["type"] == "rsi":
        what, tag = "RSI spread crossed %s 0" % e["dir"], "BUY" if e["dir"] == "above" else "SELL"
    elif e["type"] == "hd":
        what, tag = "haDelta crossed %s %s" % (e["dir"], "its SMA 3" if e.get("ref") == "sma" else "0"), "BUY" if e["dir"] == "above" else "SELL"
    elif e["type"] == "av":
        what, tag = "closed %s the AVWAP from %s" % (e["dir"], e.get("ad")), "BREAKOUT" if e["dir"] == "above" else "BREAKDOWN"
    else:
        what, tag = "closed %s %g" % (e["dir"], e["level"]), "BREAKOUT" if e["dir"] == "above" else "BREAKDOWN"
    return "%s %s%s on %s  [%s]" % (e["tf"], what, run, e["date"], tag)


def alert_progress(fin, a):
    """v8: the date up to which an alert is fully checked ("upto" in alert_log.json).
    D alerts and running-candle alerts: the last finished daily bar. Finished-bar W and M alerts: the last day of the last FINISHED
    period. Reason: a week that ends on a Thursday (Friday holiday) is known as finished only when the next week starts, and its
    check point carries the Thursday date. With the Thursday as progress (v7), a run on that Thursday hid the cross for good."""
    if a["tf"] == "D" or a["live"]:
        return fin.index[-1].date().isoformat()
    _, _, lastday, complete = _period_info(fin, a["tf"])
    done = lastday[complete]
    return pd.Timestamp(done[-1]).date().isoformat() if len(done) else a["from"]


def check_alerts(con, today=None, now=None, idx=None):
    """Evaluate every alert on finished daily bars and write alert_log.json. Returns (alert count, list of new events).
    Progress per alert is kept as a date ("upto"), so each run checks only the days since the last run.
    An alert without "repeat" is done after its first trigger."""
    today = today or date.today()
    al = read_alerts()["alerts"]
    new, frames = [], {}
    adj, auto = read_adjustments(), auto_adjust_on()      # v7: alerts see the same adjusted prices as the charts
    with LOG_LOCK:
        lg = read_alertlog()
        st, have = lg["state"], {e["id"] for e in lg["events"]}
        for k in [k for k in st if k not in {a["id"] for a in al}]:
            del st[k]                                    # alert was deleted in the page
        for a in al:
            s = st.setdefault(a["id"], {})
            if s.get("done"):
                continue
            if a["tv"] not in frames and idx and a["tv"] in idx:     # v9: an alert on an equal-weight index
                frames[a["tv"]] = idx[a["tv"]]["df"]
            if a["tv"] not in frames:
                df = pd.read_sql_query("SELECT d,o,h,l,c,v FROM daily WHERE sym=? ORDER BY d", con, params=(a["tv"],))
                if len(df):
                    df.index = pd.to_datetime(df.pop("d"))
                    df = prepare_prices(df, a["tv"], adj, auto)[0]
                frames[a["tv"]] = df if len(df) else None
            df = frames[a["tv"]]
            if df is None:
                continue
            fin = df if bar_final(df.index[-1].date(), now) else df.iloc[:-1]
            if len(fin) < 30:
                continue
            since = date.fromisoformat(s.get("upto") or a["from"])
            evs = find_events(alert_points(fin, a, since), a, since)
            if evs and not a["repeat"]:
                evs = evs[:1]
            for d, v in evs:
                eid = "%s:%s:%s" % (a["id"], d.isoformat(), a["dir"])
                if eid in have:
                    continue
                new.append({"id": eid, "aid": a["id"], "tv": a["tv"], "type": a["type"], "tf": a["tf"], "dir": a["dir"],
                            "level": a["level"], "ref": a.get("ref"), "ad": a.get("ad"), "live": a["live"], "date": d.isoformat(),
                            "val": round(v, 2) if a["type"] != "hd" else float("%.4g" % v),
                            "det": today.isoformat(), "seen": False})
            s["upto"] = alert_progress(fin, a)             # v8: see alert_progress()
            if evs and not a["repeat"]:
                s["done"] = evs[0][0].isoformat()
        ev = lg["events"] + new
        lg["events"] = [e for e in ev if not e.get("seen")] + [e for e in ev if e.get("seen")][-LOG_KEEP:]
        write_alertlog(lg)
    return len(al), new


BACKUP_DIR = None


def load_config():
    try:
        return json.loads(CONFIG.read_text(encoding="utf-8"))
    except Exception:
        return {}


def get_backup_dir(cli):
    d = cli or load_config().get("backup_dir")
    if not d:
        return None
    p = Path(d).expanduser()
    if not p.parent.exists():
        print("Backup folder %s does not exist (is Google Drive running?). Backup skipped." % p.parent)
        return None
    p.mkdir(exist_ok=True)
    return p


def mirror_flags():
    """Copy flags.json to the backup folder at once, so a flag is never lost."""
    if BACKUP_DIR and FLAGS.exists():
        try:
            shutil.copy2(FLAGS, BACKUP_DIR / "flags_latest.json")
        except OSError:
            pass


def mirror_watchlists():
    """Same for the custom watchlists."""
    if BACKUP_DIR and WATCH.exists():
        try:
            shutil.copy2(WATCH, BACKUP_DIR / "watchlists_latest.json")
        except OSError:
            pass


def mirror_avwaps():
    """v12: copy avwaps.json to the backup folder at once."""
    if BACKUP_DIR and AVWAPS.exists():
        try:
            BACKUP_DIR.mkdir(parents=True, exist_ok=True)
            shutil.copy2(AVWAPS, BACKUP_DIR / "avwaps_latest.json")
        except Exception:
            pass


def mirror_pivots():
    """v9: copy pivots.json to the backup folder at once."""
    if BACKUP_DIR and PIVOTS.exists():
        try:
            shutil.copy2(PIVOTS, BACKUP_DIR / "pivots_latest.json")
        except OSError:
            pass


def mirror_alerts():
    """Copy alerts.json to the backup folder at once."""
    if BACKUP_DIR and ALERTS.exists():
        try:
            shutil.copy2(ALERTS, BACKUP_DIR / "alerts_latest.json")
        except OSError:
            pass


def do_backup(bdir):
    keep = max(1, int(load_config().get("backup_keep", 5)))
    stamp = date.today().isoformat()
    if DB.exists():
        snap = DATA_DIR / "snapshot.tmp"
        src, dst = sqlite3.connect(DB), sqlite3.connect(snap)
        src.backup(dst)            # consistent copy, safe even if the file is in use
        dst.close()
        src.close()
        part = bdir / ("prices_%s.sqlite.gz.part" % stamp)
        with open(snap, "rb") as f, gzip.open(part, "wb", compresslevel=1) as g:   # v8: level 1 is 4.7 times faster, 2.5% larger
            shutil.copyfileobj(f, g, 1 << 20)
        part.replace(bdir / ("prices_%s.sqlite.gz" % stamp))
        snap.unlink()
        for old in sorted(bdir.glob("prices_*.sqlite.gz"))[:-keep]:
            old.unlink()
    if FLAGS.exists():
        shutil.copy2(FLAGS, bdir / "flags_latest.json")
        shutil.copy2(FLAGS, bdir / ("flags_%s.json" % stamp))
        for old in sorted(bdir.glob("flags_2*.json"))[:-30]:
            old.unlink()
    if WATCH.exists():
        shutil.copy2(WATCH, bdir / "watchlists_latest.json")
        shutil.copy2(WATCH, bdir / ("watchlists_%s.json" % stamp))
        for old in sorted(bdir.glob("watchlists_2*.json"))[:-30]:
            old.unlink()
    if ALERTS.exists():
        shutil.copy2(ALERTS, bdir / "alerts_latest.json")
        shutil.copy2(ALERTS, bdir / ("alerts_%s.json" % stamp))
        for old in sorted(bdir.glob("alerts_2*.json"))[:-30]:
            old.unlink()
    if PIVOTS.exists():                                    # v9
        shutil.copy2(PIVOTS, bdir / "pivots_latest.json")
        shutil.copy2(PIVOTS, bdir / ("pivots_%s.json" % stamp))
        for old in sorted(bdir.glob("pivots_2*.json"))[:-30]:
            old.unlink()
    if ALERTLOG.exists():
        shutil.copy2(ALERTLOG, bdir / "alert_log_latest.json")
    if ADJUSTMENTS.exists():
        shutil.copy2(ADJUSTMENTS, bdir / "price_adjustments.csv")
    for f_ in industry_files():                            # v10.2: the industry master file and the short names
        if f_ is not None:
            shutil.copy2(f_, bdir / f_.name)
    if AVWAPS.exists():                                    # v12
        shutil.copy2(AVWAPS, bdir / "avwaps_latest.json")
        shutil.copy2(AVWAPS, bdir / ("avwaps_%s.json" % stamp))
        for old in sorted(bdir.glob("avwaps_2*.json"))[:-30]:
            old.unlink()
    for ov in (OVERRIDES, OVERRIDES_OLD):
        if ov and ov.exists():
            shutil.copy2(ov, bdir / "symbol_overrides.csv")
            break


def do_restore(bdir):
    files = sorted(bdir.glob("prices_*.sqlite.gz"))
    if DB.exists():
        sys.exit("%s already exists. Rename or move it first, then run --restore again." % DB)
    if not files:
        sys.exit("No prices_*.sqlite.gz backup found in %s" % bdir)
    DATA_DIR.mkdir(exist_ok=True)
    with gzip.open(files[-1], "rb") as g, open(DB, "wb") as f:
        shutil.copyfileobj(g, f, 1 << 20)
    for name, dest in (("flags_latest.json", FLAGS), ("watchlists_latest.json", WATCH), ("alerts_latest.json", ALERTS),
                       ("alert_log_latest.json", ALERTLOG), ("pivots_latest.json", PIVOTS), ("avwaps_latest.json", AVWAPS), ("symbol_overrides.csv", OVERRIDES), ("price_adjustments.csv", ADJUSTMENTS)):
        if (bdir / name).exists() and not dest.exists():
            shutil.copy2(bdir / name, dest)
    print("Restored %s into %s" % (files[-1].name, DATA_DIR))


SAVE_LOCK = threading.Lock()   # v8: one read or save of flags, watchlists or alerts at a time
API_VER = {}                   # v8: version of flags, watchlists and alerts in this server run


def api_version(name):
    """v8: version of flags, watchlists or alerts. It starts from the server start time, so a page from an earlier server
    (an old tab) never holds a valid version. Every save increments it."""
    return API_VER.setdefault(name, "%x.0" % int(time.time() * 1000))


def api_bump(name):
    base, n = api_version(name).split(".")
    API_VER[name] = "%s.%d" % (base, int(n) + 1)
    return API_VER[name]


class Handler(BaseHTTPRequestHandler):
    """Local server. v8: GET /api/flags, /api/watchlists and /api/alerts send the header X-Chartview-Version. A save must send
    the same version back, or the server refuses it with 409: the page then reloads the data instead of overwriting it with an
    old copy (a tab from an earlier run, or another tab that saved in between)."""
    READS = {"/api/flags": ("flags", read_flags), "/api/watchlists": ("watchlists", read_watchlists),
             "/api/alerts": ("alerts", alerts_payload), "/api/pivots": ("pivots", read_pivots), "/api/avwaps": ("avwaps", read_avwaps)}     # v9: pivots. v12: AVWAP

    def _send(self, code, body=b"", ctype="text/plain", ver=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if ver:
            self.send_header("X-Chartview-Version", ver)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        p = self.path.split("?")[0]
        if p in ("/", "/index.html") and OUT_HTML.exists():
            self._send(200, OUT_HTML.read_bytes(), "text/html; charset=utf-8")
        elif p == "/api/avwap":                  # v12: one AVWAP line, computed from the database
            try:
                r = avwap_query(self.path.split("?", 1)[1] if "?" in self.path else "")
            except Exception:
                r = None
            self._send(200 if r else 404, json.dumps(r or {"error": "no data"}).encode(), "application/json")
        elif p in self.READS:
            name, fn = self.READS[p]
            with SAVE_LOCK:                      # the data and its version belong together
                body, ver = json.dumps(fn()).encode(), api_version(name)
            self._send(200, body, "application/json", ver)
        else:
            self._send(404)

    def do_POST(self):
        port = self.server.server_port
        origin = self.headers.get("Origin")
        if self.path not in ("/api/flags", "/api/watchlists", "/api/alerts", "/api/alertlog", "/api/pivots", "/api/avwaps") or \
                (origin and origin not in ("http://127.0.0.1:%d" % port, "http://localhost:%d" % port)):
            return self._send(403)
        try:
            n = int(self.headers.get("Content-Length", 0))
            if n > 4_000_000:
                return self._send(413)
            d = json.loads(self.rfile.read(n))
            if self.path == "/api/alertlog":         # marks events as seen by id: safe from any tab
                update_alertlog(d)
                return self._send(200, b"{}", "application/json")
            name = self.path[5:]                     # flags, watchlists or alerts
            with SAVE_LOCK:                          # v8: the version check and the write are one step
                if self.headers.get("X-Chartview-Version") != api_version(name):
                    return self._send(409, b'{"error":"stale"}', "application/json")
                if name == "flags":
                    write_flags({k: v for k, v in d.items() if v in COLORS and TV_RE.match(k)})
                    mirror_flags()
                elif name == "alerts":
                    write_alerts(clean_alerts(d))
                    mirror_alerts()
                elif name == "pivots":                   # v9
                    write_pivots(clean_pivots(d))
                    mirror_pivots()
                elif name == "avwaps":                   # v12
                    write_avwaps(clean_avwaps(d))
                    mirror_avwaps()
                else:
                    write_watchlists(clean_watchlists(d))
                    mirror_watchlists()
                ver = api_bump(name)
            self._send(200, b"{}", "application/json", ver)
        except Exception:
            self._send(400)

    def log_message(self, *a):
        pass


def serve(port, open_browser):
    url = "http://127.0.0.1:%d/" % port
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    except OSError:
        print("\n" + "!" * 70)
        print("PORT %d IS BUSY. Another Chartview window is still running (maybe an older version)." % port)
        print("That window serves ITS OWN page, so a browser tab would show the OLD version, not this build.")
        print("Fix: close the other black window (or press Ctrl+C in it), then run this again.")
        print("This build is saved in: %s" % OUT_HTML)
        print("!" * 70)
        return
    print("\nChartview is running at %s" % url)
    print("Keep this window open while you work. Close it to stop. To open the page again later, double-click %s." % bat("open"))
    if open_browser:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


# ----------------------------------------------------------------------------
# 4. Build the page
# ----------------------------------------------------------------------------
def tv_style(tv):
    """v9: an NSE or BSE symbol from a list file (M&M, BAJAJ-AUTO) in TradingView style (M_M, BAJAJ_AUTO), so one stock has one key
    in exports, flags and lists. candidates() maps "_" back to "&" or "-" for Yahoo."""
    ex, name = tv.split(":", 1)
    return "%s:%s" % (ex, name.replace("&", "_").replace("-", "_")) if ex in ("NSE", "BSE") else tv


def import_lists():
    """v9: every file in data\\lists (csv, txt, xlsx: the same formats as the input file, so an NSE index constituent CSV or a
    TradingView export works) becomes a watchlist named after the file: "IDX Nifty IT.csv" becomes the list "IDX Nifty IT".
    The file is the master: at every run the list gets the symbols of the file (edit the file, not the list).
    A list whose file is deleted stays as a normal watchlist. Returns [(list name, number of symbols)] for the files read."""
    LISTS_DIR.mkdir(parents=True, exist_ok=True)
    files = sorted(p for p in LISTS_DIR.iterdir() if p.is_file() and p.suffix.lower() in (".xlsx", ".xlsm", ".xls", ".csv", ".txt")
                   and not p.name.startswith("~$"))
    if not files:
        return []
    wl, done, changed = read_watchlists(), [], False
    for p in files:
        name = re.sub(r"[\x00-\x1f]", "", p.stem).strip()[:NAME_MAX].strip()
        if not name:
            continue
        try:
            syms = list(dict.fromkeys(tv_style(t) for t in read_symbols(p)))
        except Exception as e:
            print("List file %s could not be read: %s" % (p.name, str(e)[:80]))
            continue
        if not syms:
            print("List file %s holds no symbols." % p.name)
            continue
        old = next((l for l in wl["lists"] if l["name"].lower() == name.lower()), None)
        if old is None:
            wl["lists"].append({"name": name, "symbols": syms})
            changed = True
        elif old["symbols"] != syms:
            old["symbols"] = syms
            changed = True
        done.append((name, len(syms)))
    if changed:
        new = clean_watchlists(wl)
        if len(new["lists"]) < len(wl["lists"]):
            print("At most %d watchlists are allowed. Some list files were not imported." % MAX_LISTS)
        write_watchlists(new)
        mirror_watchlists()
    return done


def industry_files():
    """v10.2: the industry master file (first of IND_FILES that exists) and the short name file. Either can be None."""
    src = next((DATA_DIR / n for n in IND_FILES if (DATA_DIR / n).exists()), None)
    gp = DATA_DIR / IND_GROUPS
    return src, (gp if gp.exists() else None)


def read_industries():
    """v10.2: industry groups from data\\industries.xlsx (or .csv): the TradingView list of industries and their stocks, columns
    Industry and Symbol (other columns, for example market cap, are ignored). data\\industry_groups.csv (columns: TradingView
    industry, short name) gives each industry a short name. Industries with the same short name form one group. An industry
    without a short name keeps its TradingView name. Returns ([{"name", "symbols"}] in the order of industry_groups.csv, then
    the industries without a short name, [names of the industries without a short name])."""
    src, gp = industry_files()
    if src is None:
        return [], []
    raw = pd.read_excel(src, dtype=str) if src.suffix.lower() == ".xlsx" else pd.read_csv(src, dtype=str, encoding="utf-8-sig")
    cols = {str(c).strip().lower(): c for c in raw.columns}
    if "industry" not in cols or "symbol" not in cols:
        print("%s needs the columns Industry and Symbol. Industries are skipped." % src.name)
        return [], []
    short, order = {}, []
    if gp is not None:
        with open(gp, newline="", encoding="utf-8-sig") as f:
            for r in list(csv.reader(f))[1:]:
                if len(r) >= 2 and r[0].strip() and r[1].strip():
                    g = re.sub(r"[\x00-\x1f]", "", r[1]).strip()[:NAME_MAX].strip()
                    short[r[0].strip().lower()] = g
                    if g not in order:
                        order.append(g)
    groups, miss = {}, []
    for ind, sym in zip(raw[cols["industry"]].fillna(""), raw[cols["symbol"]].fillna("")):
        ind, m = str(ind).strip(), SYM_RE.match(str(sym).strip().upper())
        if not ind or not m:
            continue
        tv = tv_style("%s:%s" % (m.group(1) or "NSE", m.group(2)))
        g = short.get(ind.lower())
        if g is None:
            g = ind[:NAME_MAX].strip()
            if ind not in miss:
                miss.append(ind)
        lst = groups.setdefault(g, [])
        if tv not in lst:
            lst.append(tv)
    keys = [g for g in order if g in groups] + [g for g in groups if g not in order]
    return [{"name": g, "symbols": groups[g]} for g in keys], miss


def avwap_anchor(df, tf, d, how):
    """v12: the daily row of an AVWAP anchor. how "day": the first trading day on or after d. how "hi" / "lo" on a W, M or Q bar:
    the day with the highest high / lowest low of the period that holds d (the peak or the low of that candle). None: no such row."""
    t = pd.Timestamp(d)
    if how == "day" or tf == "D":
        i = int(df.index.searchsorted(t))
        return i if i < len(df) else None
    m = np.nonzero(df.index.to_period(PERIOD_FREQ[tf]) == t.to_period(PERIOD_FREQ[tf]))[0]
    if not len(m):
        return None
    return int(m[np.argmax(df["h"].values[m])] if how == "hi" else m[np.argmin(df["l"].values[m])])


def avwap_daily(df, i0):
    """v11.1: the daily AVWAP from row i0 (NaN before it): sum(price x volume) / sum(volume), price = AV_SRC of each day."""
    o, h, l, c, v = (df[k].values.astype(float) for k in ("o", "h", "l", "c", "v"))
    src = (h + l + c) / 3.0 if AV_SRC == "hlc3" else (o + h + l + c) / 4.0
    v = np.where(np.isfinite(v) & (v > 0), v, 0.0)
    pv, cv = np.cumsum(src[i0:] * v[i0:]), np.cumsum(v[i0:])
    av = np.full(len(df), np.nan)
    av[i0:] = np.where(cv > 0, pv / np.where(cv > 0, cv, 1.0), np.nan)
    return av


def avwap_rows(df, i0):
    """v12: anchored VWAP from daily row i0: sum(price x volume) / sum(volume) over the days from the anchor, price = AV_SRC of
    each day. Daily values on every timeframe: a W, M or Q candle shows the value on its last day (the forming one: today).
    Returns {tf: [[bar time, value], ...]} for the shown candles from the anchor on."""
    av = avwap_daily(df, i0)
    out = {}
    for tf in ("D", "W", "M", "Q"):
        if tf == "D":
            t, val, ok = df.index, av, np.arange(len(df)) >= i0
        else:
            st, en = period_rows(df.index, tf)[1:]
            t, val, ok = df.index[st], av[en], en >= i0
        n = CANDLES_TF[tf] + 1
        t, val, ok = t[-n:], val[-n:], ok[-n:]
        out[tf] = [[t[j].strftime("%Y-%m-%d"), round(float(val[j]), 2)] for j in range(len(t)) if ok[j] and np.isfinite(val[j])]
    return out


def avwap_query(qs):
    """v12: GET /api/avwap?tv=&tf=&d=&how= : resolve the anchor day and compute the AVWAP rows. Reads the database directly."""
    from urllib.parse import parse_qs
    q = {k: v[0] for k, v in parse_qs(qs).items()}
    tv, tf, d, how = q.get("tv", ""), q.get("tf", "D"), q.get("d", ""), q.get("how", "day")
    if not TV_RE.match(tv) or tf not in ("D", "W", "M", "Q") or not DATE_RE.match(d) or how not in ("day", "hi", "lo"):
        return None
    if tv in IDX_FRAMES:
        df = IDX_FRAMES[tv]
    else:
        con = sqlite3.connect(DB)
        try:
            df = load_prices(con, tv, read_adjustments(), auto_adjust_on())
        finally:
            con.close()
    if df is None or not len(df):
        return None
    i0 = avwap_anchor(df, tf, d, how)
    if i0 is None:
        return None
    r = df.iloc[i0]
    src = (r["h"] + r["l"] + r["c"]) / 3.0 if AV_SRC == "hlc3" else (r["o"] + r["h"] + r["l"] + r["c"]) / 4.0
    return {"d": df.index[i0].strftime("%Y-%m-%d"), "src": round(float(src), 2), "rows": avwap_rows(df, i0)}


def load_prices(con, tv, adj, auto):
    """v9: the prepared daily frame of one stock (price adjustments, cliff check), as the charts see it. None without data."""
    df = pd.read_sql_query("SELECT d,o,h,l,c,v FROM daily WHERE sym=? ORDER BY d", con, params=(tv,))
    if len(df) == 0:
        return None
    df.index = pd.to_datetime(df.pop("d"))
    return prepare_prices(df, tv, adj, auto)[0]


def build_indices(con, adj, auto, today=None, inds=None):
    """v9: one equal-weight index per watchlist named "IDX <name>", chain-linked from the members' prepared daily prices:
        index close today = index close yesterday x (1 + average of the members' daily returns)
    Open, high and low use the average of each member's open, high and low against its own previous close. The closes are exact,
    the wicks are approximate (members peak at different times). A member counts on a day when it has a bar and a previous close.
    A one-day move beyond the cliff limits (a fall of CLIFF_DROP or more, or the same size up) is left out, so an unadjusted
    corporate action cannot scar the index. The index starts on the first day that half of its members (at least IDX_MIN) trade.
    Volume = the members' traded value (close x volume). Breadth = members whose last close is above their 10-week EMA.
    v10.2: inds (from read_industries) are built the same way, with symbols IND_PREFIX + name and group "ind".
    Returns ({index symbol: {"df", "name", "list", "n", "br", "g", "mem"}}, notes)."""
    today = today or date.today()
    out, notes, cache, b10 = {}, [], {}, {}
    up = 1 / (1 - CLIFF_DROP) - 1
    todo = [(l, l["name"][len(IDX_PREFIX):].strip() or l["name"], "IDX:", "idx") for l in read_watchlists()["lists"]
            if l["name"].upper().startswith(IDX_PREFIX.upper())]
    todo += [(l, l["name"], IND_PREFIX, "ind") for l in (inds or [])]       # v10.2: industry groups
    need = {}                                          # v10.2: how many indices still need each stock (frees memory)
    for l, *_ in todo:
        for s in l["symbols"]:
            need[s] = need.get(s, 0) + 1
    for l, name, pre, grp in todo:
        tv = pre + (re.sub(r"[^A-Z0-9]+", "_", name.upper()).strip("_") or "X")
        while tv in out:
            tv += "_2"
        mem = {}
        for s in l["symbols"]:
            if s not in cache:
                cache[s] = load_prices(con, s, adj, auto)
            if cache[s] is not None and len(cache[s]) > 1:
                mem[s] = cache[s]
            need[s] -= 1                               # v10.2: no later index needs this stock: drop it from the cache
            if need[s] <= 0:
                del cache[s]
        if len(mem) < IDX_MIN:
            notes.append({"tv": tv, "kind": "note", "msg": "index %s not built: %d of %d members have data, %d needed. Run the run bat to download them."
                          % (name, len(mem), len(l["symbols"]), IDX_MIN)})
            continue
        C = pd.DataFrame({s: d["c"] for s, d in mem.items()}).sort_index()
        P = C.ffill().shift(1)
        R = {k: pd.DataFrame({s: d[k] for s, d in mem.items()}).reindex(C.index) / P - 1 for k in ("o", "h", "l", "c")}
        ok = C.notna() & P.notna() & (R["c"] > -CLIFF_DROP) & (R["c"] < up)
        n = ok.sum(axis=1).values
        hit = np.nonzero(n >= max(IDX_MIN, math.ceil(0.5 * len(mem))))[0]
        if not len(hit):
            notes.append({"tv": tv, "kind": "note", "msg": "index %s not built: never half of its members on the same day" % name})
            continue
        use = (np.arange(len(n)) >= hit[0]) & (n >= IDX_MIN)
        m = {k: R[k].where(ok).mean(axis=1).values[use] for k in R}
        c = 1000.0 * np.cumprod(1 + m["c"])
        pc = np.r_[1000.0, c[:-1]]
        o, h, lo = pc * (1 + m["o"]), pc * (1 + m["h"]), pc * (1 + m["l"])
        v = (C * pd.DataFrame({s: d["v"] for s, d in mem.items()}).reindex(C.index)).where(ok).sum(axis=1).values[use]
        df = pd.DataFrame({"o": o, "h": np.maximum.reduce([o, h, c]), "l": np.minimum.reduce([o, lo, c]), "c": c, "v": v},
                          index=C.index[use])
        above = 0
        for s, d in mem.items():                       # v10.2: once per stock (a stock can sit in an index and an industry)
            if s not in b10:
                w = resample(d, "W", today)[0]["c"]
                b10[s] = int(w.iat[-1] > w.ewm(span=10, adjust=False).mean().iat[-1])
            above += b10[s]
        out[tv] = {"df": df, "name": name, "list": l["name"], "n": len(mem), "br": [above, len(mem)], "g": grp, "mem": list(mem)}
    return out, notes


def pivot_level(df, tf, d):
    """v10.1: the REAL close of the bar of date d on timeframe tf, from the prepared daily prices. D: that day. W, M, Q: the last
    daily close of the period that holds d (a forming period: its latest close). None when the data has no such bar."""
    t = pd.Timestamp(d)
    if tf == "D":
        return round(float(df["c"].loc[t]), 4) if t in df.index else None
    m = df.index.to_period(PERIOD_FREQ[tf]) == t.to_period(PERIOD_FREQ[tf])
    return round(float(df["c"].values[m][-1]), 4) if m.any() else None


def refresh_pivots(con, adj, auto, idx):
    """v9: a pivot line is stored as stock + timeframe + bar date. Its level is recomputed from the data at every run, so a price
    adjustment added later moves the line with the history. An alert made with the pivot (field pid) gets the same level."""
    pv = read_pivots()
    if not pv["pivots"]:
        return
    frames, moved = {}, False
    for p in pv["pivots"]:
        if p["tv"] not in frames:
            frames[p["tv"]] = idx[p["tv"]]["df"] if p["tv"] in idx else load_prices(con, p["tv"], adj, auto)
        df = frames[p["tv"]]
        lv = pivot_level(df, p["tf"], p["d"]) if df is not None else None
        if lv and abs(lv - p["lv"]) > 1e-6:
            p["lv"], moved = lv, True
    if moved:
        write_pivots(pv)
        mirror_pivots()
    lvs = {p["id"]: p["lv"] for p in pv["pivots"]}
    al, hit = read_alerts(), False
    for a in al["alerts"]:
        if a.get("pid") in lvs and a["level"] != lvs[a["pid"]]:
            a["level"], hit = lvs[a["pid"]], True
    if hit:
        write_alerts(al)
        mirror_alerts()


def build(con, symbols, issues, source_name, today, listed, idx=None):
    items, market_last, last_dates = [], None, {}
    adj, auto = read_adjustments(), auto_adjust_on()      # v7: manual price adjustments and the optional automatic cliff adjustment
    idx = idx or {}
    avmap = {}                                         # v12: AVWAP anchors by stock
    for a_ in read_avwaps()["avwaps"]:
        avmap.setdefault(a_["tv"], []).append(a_)
    for tv in symbols:
        alog, cliffs = [], []
        if tv in idx:                                      # v9: an equal-weight index, built from its members' prepared prices
            df = idx[tv]["df"].copy()
        else:
            df = pd.read_sql_query("SELECT d,o,h,l,c,v FROM daily WHERE sym=? ORDER BY d", con, params=(tv,))
            if len(df) == 0:
                if not any(i["tv"] == tv for i in issues):
                    issues.append({"tv": tv, "kind": "unmapped", "msg": "no data in cache"})
                continue
            df.index = pd.to_datetime(df.pop("d"))
            df, cliffs = prepare_prices(df, tv, adj, auto, alog)   # v7: manual adjustments first, then the one-day cliff check
        for ex_, fac_, ok_ in alog:                            # v8: a line whose gap is gone is not applied. It is reported.
            if ok_:
                issues.append({"tv": tv, "kind": "note", "msg": "prices before %s multiplied by %.3f (price_adjustments.csv)" % (ex_, fac_)})
            else:
                issues.append({"tv": tv, "kind": "check", "stale": "%s,%s,%g" % (tv, ex_, fac_), "msg": "price_adjustments.csv line %s,%s,%g is NOT applied: the Yahoo prices show no such gap on that date (Yahoo has adjusted the history itself, or the date is wrong). Delete the line." % (tv, ex_, fac_)})
        for d_, pct_, fac_ in cliffs:
            line_ = "%s,%s,%.3f" % (tv, d_, fac_)              # v8: the copy-ready line is a field. The console no longer parses msg.
            if auto:
                issues.append({"tv": tv, "kind": "note", "msg": "one-day fall of %.0f%% on %s adjusted automatically, factor %.3f (auto_adjust)" % (-pct_, d_, fac_)})
            elif MARKET:                                         # v8: US stocks often fall 30 percent on news: a note, not a check
                issues.append({"tv": tv, "kind": "note", "cliff": line_, "pct": -pct_, "msg": "price fell %.0f%% in one day on %s. In the US this is usually real news. Only if TradingView shows NO fall there, add this line to price_adjustments.csv:  %s   To hide this note, add:  %s,%s,1" % (-pct_, d_, line_, tv, d_)})
            else:
                issues.append({"tv": tv, "kind": "check", "cliff": line_, "pct": -pct_, "msg": "price fell %.0f%% in one day on %s. Possible demerger or rights issue that Yahoo did not adjust, so older prices distort the RSI. If TradingView adjusts it, add this line to data\\price_adjustments.csv:  %s   If TradingView shows the same crash, add %s,%s,1 instead: it marks the fall as real and hides this check." % (-pct_, d_, line_, tv, d_)})
        last_dates[tv] = df.index[-1].date()
        market_last = max(market_last or last_dates[tv], last_dates[tv])
        row = con.execute("SELECT yf FROM symbols WHERE tv=?", (tv,)).fetchone()
        ex, name = tv.split(":", 1)
        item = {"tv": tv, "ex": ex, "s": name, "yf": row[0] if row else "", "x": 0 if tv in listed else 1,
                "last": round(float(df["c"].iloc[-1]), 2),
                "chg": round(float(df["c"].iloc[-1] / df["c"].iloc[-2] - 1) * 100, 2) if len(df) > 1 else None}
        item["h52"], item["pct_52wh"] = hi52(df)       # v5: 52-week high and distance of the last close to it (percent)
        item["perf"] = perf_list(df["c"].values)       # v5: 1W, 1M, 3M, 6M, 1Y change (the sort menu). Today is "chg"
        ath = float(df["h"].max())                     # v9.1: all-time high = highest real daily high of the stored history
        item["ath"], item["dath"] = round(ath, 4), round((float(df["c"].iloc[-1]) / ath - 1) * 100, 2)
        if tv in idx:                                  # v9: index fields. s = display name, list = the watchlist with its members
            item.update({"k": "idx", "s": idx[tv]["name"], "list": idx[tv]["list"], "n": idx[tv]["n"], "br": idx[tv]["br"]})
            if idx[tv].get("g") == "ind":              # v10.2: an industry. mem = its member stocks (the member view)
                item.update({"g": "ind", "mem": idx[tv]["mem"]})
        if tv in avmap:                                # v12: AVWAP lines of this stock, so the page draws them at once
            item["av"] = {}
            for a_ in avmap[tv]:
                i0_ = avwap_anchor(df, "D", a_["d"], "day")
                if i0_ is not None:
                    item["av"][a_["d"]] = avwap_rows(df, i0_)
        timeframes = ("D", "W", "M", "Q")
        ad_d, tr_d = adr_by_bar(df, "D"), tight_by_bar(df, "D")    # v9: daily values once. W, M, Q take the last day of each bar
        frames = {tf: resample(df, tf, today) for tf in timeframes}
        # v9.1: old ATH per timeframe = highest high BEFORE the latest candle of that timeframe (for the ATH filter)
        item["path"] = {tf: (round(float(frames[tf][0]["h"].values[:-1].max()), 4) if len(frames[tf][0]) > 1 else None) for tf in timeframes}
        sp = {tf: spread(frames[tf][0]["c"].values.astype(float)) for tf in frames}
        wk_key = df.index.to_period("W-SUN")
        # Rail: D uses the weekly state, W uses the monthly state. M and Q have no rail.
        rail = {"D": rail_codes(sp["W"], wk_key.unique(), wk_key),
                "W": rail_codes(sp["M"], df.index.to_period("M").unique(), frames["W"][0].index.to_period("M")),
                "M": [],
                "Q": []}
        for tf in timeframes:
            fr, forming = frames[tf]
            cnt = CANDLES_TF[tf]
            ha = f_ha_cols(fr)            # v5: computed once. pack() and the Heiken Ashi inside bar flags both use it
            item[tf] = {"c": pack(fr, False, cnt), "h": pack(fr, True, cnt, ha),
                        "ib": inside_str(fr["h"].values, fr["l"].values, cnt),    # v5: inside bar flags on candles
                        "hd": tail_sig(hadelta(ha)[0], cnt), "hs": tail_sig(hadelta(ha)[1], cnt),     # v7: haDelta and its SMA 3 (Heiken Ashi values only)
                        "ibh": inside_str(ha[1], ha[2], cnt),                     # v5: inside bar flags on Heiken Ashi
                        "vs": {str(n): tail_list(fr["v"].rolling(n).mean().values, 0, cnt) for n in VOL_SMAS},   # v5: volume SMAs
                        "v": [float(x) for x in fr["v"].iloc[-(cnt + 1):].tolist()],
                        "e": pack_ema(fr, cnt),
                        "r": tail_list(sp[tf], 2, cnt),
                        "a": tail_list(ad_d if tf == "D" else ad_d[period_rows(df.index, tf)[2]], 2, cnt),
                        "t": tail_list(tr_d if tf == "D" else tr_d[period_rows(df.index, tf)[2]], 3, cnt),   # v9: tightness ADR(5)/ADR(20)
                        "rail": [int(x) for x in rail[tf][-(cnt + 1):]],
                        "f": 1 if forming else 0}
        items.append(item)

    for tv, ld in last_dates.items():
        if (market_last - ld).days > STALE_DAYS:
            issues.append({"tv": tv, "kind": "stale", "msg": "last candle is %s, market data goes to %s" % (ld, market_last)})

    payload = {
        "meta": {"market": MARKET, "candles": CANDLES_TF, "adr_len": ADR_LEN, "asof": str(market_last) if market_last else "",
                 "generated": datetime.now().strftime("%Y-%m-%d %H:%M"), "source": source_name,
                 "total": len(listed), "shown": len(items), "lists": str(LISTS_DIR)},
        "symbols": items,
        "issues": issues,
    }
    data_json = json.dumps(payload, separators=(",", ":")).replace("</", "<\\/")
    html = TEMPLATE.read_text(encoding="utf-8")
    html = html.replace("/*__LIB__*/", LIB.read_text(encoding="utf-8")).replace("__DATA_JSON__", data_json)
    OUT_DIR.mkdir(exist_ok=True)
    OUT_HTML.write_text(html, encoding="utf-8")
    return len(items)


# ----------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Local Chartview for TradingView screener exports")
    ap.add_argument("--input", help="input file (default: newest file in input/)")
    ap.add_argument("--no-fetch", action="store_true", help="skip download, rebuild page from cache")
    ap.add_argument("--full", action="store_true", help="download full history again for every symbol")
    ap.add_argument("--no-open", action="store_true", help="do not open the browser")
    ap.add_argument("--workers", type=int, default=WORKERS)
    ap.add_argument("--no-serve", action="store_true", help="only build the page, do not start the local server")
    ap.add_argument("--port", type=int, default=PORT)
    ap.add_argument("--backup", action="store_true", help="back up data now (to backup_dir) and exit")
    ap.add_argument("--restore", action="store_true", help="restore the newest backup into data/ and exit")
    ap.add_argument("--backup-dir", help="backup folder (default: backup_dir in config.json)")
    ap.add_argument("--market", default="", help="separate data set, for example: us (uses data_us, input_us, output_us)")
    ap.add_argument("--audit", metavar="SYMBOL", help="v7: compare the RSI spread of one stock under different price treatments, for example --audit NSE:STLTECH")
    a = ap.parse_args()
    global BACKUP_DIR
    m = re.sub(r"[^a-z0-9_-]", "", a.market.lower())
    if m:
        set_market(m)                        # v8: every market path is set in one place
        INPUT_DIR.mkdir(exist_ok=True)
        print("Market: %s  (data folder: %s)" % (m, DATA_DIR.name))
    BACKUP_DIR = get_backup_dir(a.backup_dir)
    if m and BACKUP_DIR:
        BACKUP_DIR = BACKUP_DIR / m
        BACKUP_DIR.mkdir(exist_ok=True)
    if a.backup or a.restore:
        if not BACKUP_DIR:
            sys.exit("No usable backup folder. Set backup_dir in config.json or use --backup-dir.")
        if a.restore:
            do_restore(BACKUP_DIR)
        else:
            do_backup(BACKUP_DIR)
            print("Backup saved in %s" % BACKUP_DIR)
        return

    if a.audit:
        do_audit(a.audit)
        return

    path = Path(a.input) if a.input else newest_input()
    symbols = read_symbols(path)
    if not symbols:
        sys.exit("No symbols found in %s" % path)
    print("Input: %s  (%d symbols)" % (path.name, len(symbols)))

    if not a.no_fetch:
        try:
            import yfinance  # noqa: F401
        except ImportError:
            sys.exit("yfinance is missing. Run:  pip install yfinance pandas numpy openpyxl")

    con = open_db()
    issues = []
    try:
        imported = import_lists()            # v9: list files in data\lists become watchlists (IDX lists become indices)
        if imported:
            print("Lists from %s: %s" % (LISTS_DIR, ", ".join("%s (%d)" % x for x in imported)))
    except Exception as ex:
        print("List import FAILED: %s" % ex)
    inds = []
    try:
        inds, imiss = read_industries()      # v10.2: industry groups from data\industries.xlsx and data\industry_groups.csv
        if inds:
            print("Industries: %d groups, %d stocks (%s)" % (len(inds), sum(len(l["symbols"]) for l in inds), industry_files()[0].name))
        if imiss:
            print("Industries without a short name in %s (they keep their TradingView name): %s" % (IND_GROUPS, ", ".join(imiss)))
    except Exception as ex:
        print("Industry import FAILED: %s" % ex)
    isyms = [s for l in inds for s in l["symbols"]] + avwap_symbols()     # v12: AVWAP stocks are kept up to date too
    flagged = read_flags()
    allsyms = list(symbols)    # export symbols first, then flagged, watchlist, alert, pivot, industry and AVWAP stocks (kept up to date too)
    wsyms, asyms, psyms = watch_symbols(), alert_symbols(), pivot_symbols()
    for t in list(flagged) + wsyms + asyms + psyms + isyms:
        if t not in allsyms and not t.startswith("IDX:"):      # v9: an index is built from its members, never downloaded
            allsyms.append(t)
    if len(allsyms) > len(symbols):          # v7: say it clearly. Tracked stocks are part of every normal update.
        out = set(symbols)
        print("Tracked stocks outside the input file: %d (flags %d, watchlists %d, alerts %d, pivots %d, industries and AVWAP %d). %s" % (
            len(allsyms) - len(symbols), len(set(flagged) - out), len(set(wsyms) - out), len(set(asyms) - out), len(set(psyms) - out),
            len(set(isyms) - out),
            "NOT updated now: this is a --no-fetch run." if a.no_fetch else "They are updated in every normal run, like the input file."))
    if not a.no_fetch:
        have = con.execute("SELECT v FROM meta WHERE k='history_years'").fetchone()
        full = a.full or have is None or have[0] != str(HISTORY_YEARS)
        if full and not a.full:
            print("History depth changed to %d years: one-time full download." % HISTORY_YEARS)
        issues = update_cache(con, allsyms, read_overrides(), full, a.workers)
        if not any(i["kind"] == "failed" for i in issues):
            con.execute("INSERT OR REPLACE INTO meta VALUES ('history_years', ?)", (str(HISTORY_YEARS),))
            con.commit()
    try:
        n_hol = clean_holidays(con)
        if n_hol:
            print("Cleaned %d bogus holiday candles (flat bars on days the exchange was closed)." % n_hol)
    except Exception as ex:
        print("Holiday clean-up FAILED: %s" % ex)
    adj_, auto_, idx = read_adjustments(), auto_adjust_on(), {}
    try:
        idx, inotes = build_indices(con, adj_, auto_, inds=inds)    # v9: IDX lists. v10.2: and the industry groups
        issues += inotes
        IDX_FRAMES.clear()
        IDX_FRAMES.update({k: v["df"] for k, v in idx.items()})   # v12: for AVWAP requests on an index
        ni = [v["name"] for v in idx.values() if v["g"] == "idx"]
        if ni:
            print("Indices: %d (%s)" % (len(ni), ", ".join(ni)))
        if len(idx) > len(ni):
            print("Industry indices built: %d of %d" % (len(idx) - len(ni), len(inds)))
    except Exception as ex:
        print("Index build FAILED: %s" % ex)
    try:
        refresh_pivots(con, adj_, auto_, idx)              # v9: pivot levels (and their alerts) follow the data
    except Exception as ex:
        print("Pivot refresh FAILED: %s" % ex)
    try:
        n_al, new_al = check_alerts(con, idx=idx)
        if n_al:
            print("\nAlerts: %d set, %d new trigger%s (checked on finished daily bars)" % (n_al, len(new_al), "" if len(new_al) == 1 else "s"))
            for e in new_al:
                print("  %-18s %s" % (e["tv"], alert_text(e)))
    except Exception as ex:
        print("Alert check FAILED: %s" % ex)
    shown = build(con, allsyms + list(idx), issues, path.name, date.today(), set(symbols), idx)
    con.close()
    if BACKUP_DIR and not a.no_fetch:
        try:
            do_backup(BACKUP_DIR)
            print("Backup saved in %s" % BACKUP_DIR)
        except Exception as e:
            print("Backup FAILED: %s" % e)

    extra = len(allsyms) - len(symbols)
    print("\nBuilt %s  (%d charts. Input file: %d symbols. Extra from flags and watchlists: %d)"
          % (OUT_HTML, shown, len(symbols), extra))
    bad = [i for i in issues if i["kind"] not in ("note", "check")]
    if bad:
        print("Issues (%d). The page lists them under the Issues button:" % len(bad))
        for i in bad:
            print("  %-18s %-9s %s" % (i["tv"], i["kind"], i["msg"]))
    chk = [i for i in issues if i["kind"] == "check" and i.get("cliff")]
    if chk:                                  # v7: suspected corporate actions, printed ready to copy into the adjustments file
        print("\nPossible price jumps Yahoo did not adjust: %d (a one-day fall of %d%% or more)." % (len(chk), round(CLIFF_DROP * 100)))
        print("A demerger, split or bonus that Yahoo missed leaves a false cliff in the history, and it distorts the RSI spread.")
        print("Check each date on the TradingView chart. If TradingView shows NO crash there, keep the line as it is.")
        print("If TradingView shows the same crash, change the factor (third value) to 1: the fall is marked as real and not reported again.")
        print("Then copy the lines between the markers into this file (add them at the end if it exists):")
        print("  " + str(ADJUSTMENTS))
        print("----- copy from here -----")
        for i in chk:
            print("%s,fell %.0f%%" % (i["cliff"], i["pct"]))
        print("----- to here -----")
        print("Run %s after you save the file. Applied lines then show as notes. Lines with factor 1 disappear." % bat("open"))
    stale = [i for i in issues if i.get("stale")]
    if stale:                                # v8: lines that would adjust twice, or that hit no gap
        print("\nprice_adjustments.csv lines NOT applied: %d. The Yahoo prices show no such gap on that date any more" % len(stale))
        print("(Yahoo has adjusted the history itself, or the date is wrong). Delete these lines from %s:" % ADJUSTMENTS)
        for i in stale:
            print("  " + i["stale"])
    usc = [i for i in issues if i["kind"] == "note" and i.get("cliff")]
    if usc:                                  # v8: US one-day falls are notes only
        print("\n%s: %d one-day falls of %d%% or more are listed as notes under Issues (usually real news, so no copy block)."
              % (MARKET.upper(), len(usc), round(CLIFF_DROP * 100)))
        print("To hide one, add SYMBOL,yyyy-mm-dd,1 to %s. To check one stock: python chartview.py --market %s --audit SYMBOL"
              % (ADJUSTMENTS, MARKET))
    if a.no_serve:
        print("Server not started: flags and watchlists cannot be saved from this page.")
    else:
        serve(a.port, not a.no_open)


if __name__ == "__main__":
    main()
