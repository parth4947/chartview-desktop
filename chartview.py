#!/usr/bin/env python3
"""
chartview.py - Local Chartview v12 (India and US, fast SQLite WAL + metrics_cache, live Sync EOD, clean UI).

What a normal run does (india_run.bat / us_run.bat):
  1. Reads the newest export in ..\input (or ..\input_us), imports data\lists and industries.
  2. Updates SQLite cache (WAL mode) with authentic 60-symbol batches, 14-day overlap, weekly 120-day deep split check.
  3. Cleans bogus flat holiday candles, updates incremental metrics_cache, builds IDX & Industry indices, refreshes pivots, checks alerts.
  4. Starts the local server immediately (no slow 50+ MB HTML build!) and opens the browser.
  5. Backs up to Google Drive (with PermissionError retry) in the background so you can start studying charts at once.
  6. Inside the browser: ZERO Yahoo downloads on page flips; click "Sync EOD" anytime to fetch latest EOD + backup to Drive.

Usage (same CLI as v11):
  python chartview.py                  normal run (download, prepare, serve, open browser, Drive backup)
  python chartview.py --no-fetch       open fast from saved data (no download, no backup; india_open.bat)
  python chartview.py --full           re-download full 30-year history for every symbol
  python chartview.py --input FILE     use a specific export file
  python chartview.py --no-open        do not open the browser
  python chartview.py --no-serve       prepare and back up only, do not start the server
  python chartview.py --port N         server port (India 8765, US 8766)
  python chartview.py --market us      US data set (data_us, input_us)
  python chartview.py --backup         back up data now and exit
  python chartview.py --restore        restore newest backup into data/ (only when DB does not exist)
  python chartview.py --audit SYMBOL   compare RSI spread of one stock raw vs adjusted
"""
import argparse
import base64
import csv
import gzip
import hashlib
import io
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
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import numpy as np
import pandas as pd

from indicators import (
    ADR_LEN,
    AV_SRC,
    CANDLES_TF,
    CLIFF_DROP,
    CLIFF_YEARS,
    alert_points,
    alert_progress,
    alert_text,
    avwap_anchor,
    avwap_rows,
    bar_final,
    compute_symbol,
    find_events,
    pivot_level,
    prepare_prices,
    resample_ohlcv,
    rsi_spread,
)

# ----------------------------------------------------------------------------
# Settings (matching v11.1 constants)
# ----------------------------------------------------------------------------
HISTORY_YEARS = 30
COLORS = ("red", "orange", "yellow", "green", "blue", "purple")
PORT = 8765
OVERLAP_DAYS = 14
DEEP_DAYS = 120
DEEP_EVERY = 7
SPLIT_TOL = 0.005
STALE_DAYS = 7
MAX_LISTS = 60
NAME_MAX = 40
MAX_SYMS = 5000
WORKERS = 4
BATCH = 60
HOLIDAY_SHARE = 0.8
HOLIDAY_MIN = 30
FLAT_SQL = "o = h AND h = l AND l = c"
IDX_PREFIX = "IDX "
IND_PREFIX = "IDX:IND_"
IDX_MIN = 3
PIVOTS_PER = 3
MAX_PIVOTS = 2000
AV_PER = 3
MAX_AVWAPS = 2000
MAX_ALERTS = 500
LOG_KEEP = 400
IND_FILES = ("industries.xlsx", "industries.csv")
IND_GROUPS = "industry_groups.csv"
US_EXCHANGES = ("NASDAQ", "NYSE", "AMEX", "NYSEARCA", "ARCA", "BATS", "CBOE")

SYM_RE = re.compile(r"^(?:([A-Z]+):)?([A-Z0-9&_\-\.]+)$")
TV_RE = re.compile(r"^[A-Z0-9_&\-\.]+:[A-Z0-9_&\-\.]+$")
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent if any((ROOT.parent / p).exists() for p in ("data", "data_us", "input", "config.json", "v11")) else ROOT
STATIC_DIR = ROOT / "static"
CONFIG = REPO / "config.json"


def find_local_lw_js():
    cands = [ROOT / "lib" / "lightweight-charts.standalone.production.js"]
    if REPO != ROOT:
        for d in sorted(REPO.glob("v*"), reverse=True):
            cands.append(d / "lib" / "lightweight-charts.standalone.production.js")
    for p in cands:
        if p.exists() and p.is_file():
            return p
    return None


LW_LOCAL_PATH = find_local_lw_js()


def load_config() -> dict:
    try:
        return json.loads(CONFIG.read_text(encoding="utf-8"))
    except Exception:
        return {}


def tv_style(tv: str) -> str:
    ex, name = tv.split(":", 1)
    return "%s:%s" % (ex, name.replace("&", "_").replace("-", "_")) if ex in ("NSE", "BSE") else tv


def parse_symbols_from_bytes(filename: str, raw_bytes: bytes, default_exch: str = "NSE") -> list[str]:
    suf = Path(filename).suffix.lower()
    if suf in (".xlsx", ".xlsm", ".xls"):
        raw = pd.read_excel(io.BytesIO(raw_bytes), header=None, dtype=str).fillna("")
        rows = raw.values.tolist()
    elif suf == ".csv":
        text = raw_bytes.decode("utf-8-sig", errors="replace")
        rows = [r for r in csv.reader(io.StringIO(text)) if r]
    else:
        text = raw_bytes.decode("utf-8-sig", errors="replace")
        rows = [[t] for t in re.split(r"[,\r\n;]+", text) if t.strip() and not t.strip().startswith("#")]

    col, exch_col, start = 0, None, 0
    if rows:
        head = [str(c).strip().lower() for c in rows[0]]
        for name in ("symbol", "symbols", "ticker", "nse symbol", "nse code"):
            if name in head:
                col, start = head.index(name), 1
                break
        if "exchange" in head:
            exch_col = head.index("exchange")

    out, seen = [], set()
    for r in rows[start:]:
        if col >= len(r):
            continue
        cell = str(r[col]).strip().upper()
        if not cell or cell in ("NAN", "NONE", "TICKER", "SYMBOL"):
            continue
        m = SYM_RE.match(cell)
        if not m:
            continue
        ex, name = m.group(1), m.group(2)
        if not ex:
            ex = str(r[exch_col]).strip().upper() if exch_col is not None and exch_col < len(r) and r[exch_col] else default_exch
        tv = tv_style("%s:%s" % (ex, name))
        if tv not in seen:
            seen.add(tv)
            out.append(tv)
    return out


def read_symbols(path: Path, default_exch: str = "NSE") -> list[str]:
    return parse_symbols_from_bytes(path.name, path.read_bytes(), default_exch=default_exch)


def candidates(tv: str, overrides: dict) -> list[str]:
    if tv in overrides:
        return [overrides[tv]]
    ex, name = tv.split(":", 1)
    if ex in US_EXCHANGES:
        return [name] + ([name.replace(".", "-")] if "." in name else [])
    variants = [name]
    if "_" in name:
        variants += [name.replace("_", "&"), name.replace("_", "-")]
    first, second = (".BO", ".NS") if ex == "BSE" else (".NS", ".BO")
    return [v + first for v in variants] + [v + second for v in variants]


def _write_json_atomic(path: Path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, indent=1), encoding="utf-8")
    tmp.replace(path)


def _retry_copy(src: Path, dst: Path, tries: int = 6, delay: float = 2.0):
    for i in range(tries):
        try:
            shutil.copy2(src, dst)
            return
        except PermissionError:
            if i == tries - 1:
                raise
            time.sleep(delay)
        except OSError:
            return


# ----------------------------------------------------------------------------
# Yahoo download helpers (authentic v11 logic, optimized DB I/O)
# ----------------------------------------------------------------------------
def normalize_yahoo(df: pd.DataFrame) -> pd.DataFrame:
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
    d["v"] = d["v"].fillna(0.0)
    d["h"] = d[["o", "h", "l", "c"]].max(axis=1)
    d["l"] = d[["o", "h", "l", "c"]].min(axis=1)
    return d


def fetch_yahoo(yf_sym: str, start: date) -> pd.DataFrame:
    import yfinance as yf
    df = yf.Ticker(yf_sym).history(start=start.isoformat(), auto_adjust=False, actions=False)
    return normalize_yahoo(df)


def retry_call(fn, tries: int = 3, base: float = 1.5):
    last = None
    for i in range(tries):
        try:
            return fn()
        except Exception as e:
            last = e
            if i < tries - 1:
                time.sleep(base * (2 ** i))
    raise last


def adjusted_mismatch(tail: pd.DataFrame, new: pd.DataFrame) -> bool:
    common = tail.index.intersection(new.index)
    common = common[common < tail.index[-1]]
    if len(common) == 0:
        return False
    a, b = tail.loc[common, "c"], new.loc[common, "c"]
    return bool(((a - b).abs() / a).max() > SPLIT_TOL)


def batch_download(names: list[str], start: date) -> dict:
    import yfinance as yf
    raw = yf.download(
        names,
        start=start.isoformat(),
        group_by="ticker",
        auto_adjust=False,
        actions=False,
        threads=True,
        progress=False,
    )
    out = {}
    if raw is None or len(raw) == 0:
        return out
    if isinstance(raw.columns, pd.MultiIndex):
        for t in raw.columns.get_level_values(0).unique():
            try:
                d = normalize_yahoo(raw[t])
            except Exception:
                continue
            if len(d):
                out[t] = d
    elif len(names) == 1:
        d = normalize_yahoo(raw)
        if len(d):
            out[names[0]] = d
    return out


def clean_holidays(con: sqlite3.Connection, recent_days: int = 45) -> int:
    """Authentic v11 holiday cleanup (Rule A + Rule B + _clean_fresh)."""
    first = con.execute("PRAGMA user_version").fetchone()[0] < 1
    row = con.execute("SELECT v FROM meta WHERE k='clean_full'").fetchone()
    fresh = set(json.loads(row[0])) if row else set()
    syms = [r[0] for r in con.execute("SELECT tv FROM symbols")]
    deleted = 0
    if first or len(fresh) >= max(1, 0.5 * len(syms)):
        hol = [
            d for d, n, f in con.execute("SELECT d, COUNT(*), SUM(%s) FROM daily GROUP BY d" % FLAT_SQL)
            if n >= HOLIDAY_MIN and f >= HOLIDAY_SHARE * n
        ]
        deleted += con.execute("DELETE FROM daily WHERE v = 0 AND " + FLAT_SQL).rowcount
        for i in range(0, len(hol), 400):
            part = hol[i:i + 400]
            deleted += con.execute(
                "DELETE FROM daily WHERE %s AND d IN (%s)" % (FLAT_SQL, ",".join("?" * len(part))), part
            ).rowcount
        con.execute("PRAGMA user_version = 1")
    else:
        since = (date.today() - timedelta(days=recent_days)).isoformat()
        tally = {}
        for s in syms:
            for d, f in con.execute("SELECT d, (%s) FROM daily WHERE sym=? AND d >= ?" % FLAT_SQL, (s, since)):
                t = tally.setdefault(d, [0, 0])
                t[0] += 1
                t[1] += 1 if f else 0
        hol = [d for d, (n, f) in tally.items() if n >= HOLIDAY_MIN and f >= HOLIDAY_SHARE * n]
        for s in syms:
            deleted += con.execute("DELETE FROM daily WHERE sym=? AND d >= ? AND v = 0 AND " + FLAT_SQL, (s, since)).rowcount
            if hol:
                deleted += con.execute(
                    "DELETE FROM daily WHERE sym=? AND %s AND d IN (%s)" % (FLAT_SQL, ",".join("?" * len(hol))),
                    [s] + hol,
                ).rowcount
        if fresh:
            deleted += _clean_fresh(con, sorted(fresh), syms)
    con.execute("DELETE FROM meta WHERE k='clean_full'")
    con.commit()
    return deleted


def _clean_fresh(con: sqlite3.Connection, fresh: list[str], syms: list[str]) -> int:
    deleted, cands = 0, set()
    for s in fresh:
        deleted += con.execute("DELETE FROM daily WHERE sym=? AND v = 0 AND " + FLAT_SQL, (s,)).rowcount
        cands.update(d for (d,) in con.execute("SELECT d FROM daily WHERE sym=? AND " + FLAT_SQL, (s,)))
    if not cands:
        return deleted
    cl, fs = sorted(cands), set(fresh)
    listed, traded = dict.fromkeys(cl, 0), dict.fromkeys(cl, 0)
    for s in syms:
        if s in fs:
            continue
        lo, hi = con.execute("SELECT MIN(d), MAX(d) FROM daily WHERE sym=?", (s,)).fetchone()
        if lo is None:
            continue
        for d in cl[bisect_left(cl, lo):bisect_right(cl, hi)]:
            listed[d] += 1
        for i in range(0, len(cl), 400):
            part = cl[i:i + 400]
            for d, f in con.execute(
                "SELECT d, (%s) FROM daily WHERE sym=? AND d IN (%s)" % (FLAT_SQL, ",".join("?" * len(part))),
                [s] + part,
            ):
                if not f:
                    traded[d] += 1
    hol = [d for d in cl if listed[d] >= HOLIDAY_MIN and traded[d] < (1.0 - HOLIDAY_SHARE) * listed[d]]
    for s in fresh:
        for i in range(0, len(hol), 400):
            part = hol[i:i + 400]
            deleted += con.execute(
                "DELETE FROM daily WHERE sym=? AND %s AND d IN (%s)" % (FLAT_SQL, ",".join("?" * len(part))),
                [s] + part,
            ).rowcount
    return deleted


# ----------------------------------------------------------------------------
# Engine: Fast SQLite WAL + metrics_cache + LRU chart cache + Sync EOD
# ----------------------------------------------------------------------------
class ChartviewEngine:
    def __init__(self, market: str = "", backup_dir_cli: str = None, workers: int = WORKERS):
        self.market = re.sub(r"[^a-z0-9_-]", "", (market or "").lower())
        sfx = "_" + self.market if self.market else ""
        self.default_exch = "NASDAQ" if self.market == "us" else "NSE"
        self.workers = max(1, int(workers))

        self.input_dir = REPO / ("input" + sfx)
        self.data_dir = REPO / ("data" + sfx)
        self.input_dir.mkdir(parents=True, exist_ok=True)
        self.data_dir.mkdir(parents=True, exist_ok=True)

        self.db_path = self.data_dir / "prices.sqlite"
        self.flags_path = self.data_dir / "flags.json"
        self.watch_path = self.data_dir / "watchlists.json"
        self.alerts_path = self.data_dir / "alerts.json"
        self.alertlog_path = self.data_dir / "alert_log.json"
        self.pivots_path = self.data_dir / "pivots.json"
        self.avwaps_path = self.data_dir / "avwaps.json"
        self.adj_path = self.data_dir / "price_adjustments.csv"
        self.overrides_path = self.data_dir / "symbol_overrides.csv"
        self.overrides_fallback = None if self.market else next(
            (p for p in (ROOT / "symbol_overrides.csv", REPO / "v11" / "symbol_overrides.csv") if p.exists()),
            None,
        )
        self.lists_dir = self.data_dir / "lists"
        self.lists_dir.mkdir(parents=True, exist_ok=True)
        self.backup_dir_cli = backup_dir_cli

        self.lock = threading.RLock()
        self.save_lock = threading.Lock()
        self.log_lock = threading.Lock()
        self.api_ver = {}

        self.export_symbols: list[str] = []
        self.export_source: str = ""
        self.summaries: dict[str, dict] = {}
        self.chart_lru: OrderedDict[str, dict] = OrderedDict()
        self.chart_lru_max = 256
        self.idx_data: dict[str, dict] = {}
        self.issues: list[dict] = []
        self.market_asof: str = ""
        self.sync_state: dict = {"running": False, "phase": "idle", "done": 0, "total": 0, "message": "Ready", "logs": []}

        self._init_db()

    def bat(self, kind: str) -> str:
        return "%s_%s.bat" % (self.market or "india", kind)

    @property
    def backup_dir(self):
        d = self.backup_dir_cli or load_config().get("backup_dir")
        if not d:
            return None
        p = Path(d).expanduser()
        if not p.parent.exists():
            return None
        p.mkdir(exist_ok=True)
        if self.market:
            p = p / self.market
            p.mkdir(exist_ok=True)
        return p

    def auto_adjust_on(self) -> bool:
        return bool(load_config().get("auto_adjust")) and not self.market

    def open_db(self) -> sqlite3.Connection:
        con = sqlite3.connect(str(self.db_path), timeout=30.0)
        con.execute("PRAGMA journal_mode=WAL")
        con.execute("PRAGMA synchronous=NORMAL")
        con.execute("PRAGMA cache_size=-64000")
        con.execute("PRAGMA temp_store=MEMORY")
        return con

    def _init_db(self):
        con = self.open_db()
        try:
            con.execute(
                "CREATE TABLE IF NOT EXISTS daily("
                "sym TEXT, d TEXT, o REAL, h REAL, l REAL, c REAL, v REAL, PRIMARY KEY(sym, d))"
            )
            con.execute("CREATE TABLE IF NOT EXISTS symbols(tv TEXT PRIMARY KEY, yf TEXT, updated TEXT)")
            con.execute("CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)")
            # Extra cache table (100% ignored by v1-v11, rollback-safe)
            con.execute(
                "CREATE TABLE IF NOT EXISTS metrics_cache("
                "sym TEXT PRIMARY KEY, last_d TEXT, adj_sig TEXT, summary_json TEXT)"
            )
            con.commit()
        finally:
            con.close()

    # ---------- Versioning ----------
    def api_version(self, name: str) -> str:
        return self.api_ver.setdefault(name, "%x.0" % int(time.time() * 1000))

    def api_bump(self, name: str) -> str:
        base, n = self.api_version(name).split(".")
        self.api_ver[name] = "%s.%d" % (base, int(n) + 1)
        return self.api_ver[name]

    # ---------- Input & Lists ----------
    def newest_input(self) -> Path:
        files = [
            p for p in self.input_dir.glob("*")
            if p.is_file() and p.suffix.lower() in (".xlsx", ".xlsm", ".xls", ".csv", ".txt") and not p.name.startswith("~$")
        ]
        if not files:
            sys.exit("No input file found. Put your TradingView export in: %s" % self.input_dir)
        return max(files, key=lambda p: p.stat().st_mtime)

    def list_input_files(self) -> list[dict]:
        files = [
            p for p in self.input_dir.glob("*")
            if p.is_file() and p.suffix.lower() in (".xlsx", ".xlsm", ".xls", ".csv", ".txt") and not p.name.startswith("~$")
        ]
        files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
        return [
            {"name": p.name, "mtime": datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d %H:%M")}
            for p in files[:25]
        ]

    def read_overrides(self) -> dict:
        ov = {}
        src = self.overrides_path if self.overrides_path.exists() else self.overrides_fallback
        if src and src.exists():
            with open(src, newline="", encoding="utf-8-sig") as f:
                for r in csv.reader(f):
                    if len(r) >= 2 and ":" in r[0] and not r[0].startswith("#"):
                        ov[r[0].strip().upper()] = r[1].strip()
        return ov

    def read_adjustments(self) -> dict:
        out = {}
        if self.adj_path.exists():
            with open(self.adj_path, newline="", encoding="utf-8-sig") as f:
                for r in csv.reader(f):
                    try:
                        tv, ex, fac = r[0].strip().upper(), r[1].strip(), float(r[2])
                    except (IndexError, ValueError):
                        continue
                    if not DATE_RE.match(ex):
                        try:
                            ex = pd.to_datetime(ex).strftime("%Y-%m-%d")
                        except Exception:
                            continue
                    if tv.startswith("#") or not TV_RE.match(tv) or not (0.01 <= fac <= 100):
                        continue
                    out.setdefault(tv, []).append((ex, fac))
        return out

    def append_adjustment(self, tv: str, ex: str, fac: float):
        tv = tv.strip().upper()
        if not TV_RE.match(tv) or not DATE_RE.match(ex) or not (0.01 <= fac <= 100):
            raise ValueError("Invalid adjustment parameters")
        self.adj_path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.adj_path, "a", newline="", encoding="utf-8") as f:
            csv.writer(f).writerow([tv, ex, round(fac, 4) if fac != 1 else 1])
        self._mirror(self.adj_path, "price_adjustments.csv")
        self.invalidate_symbol(tv)

    def _adj_sig(self, tv: str, adj: dict) -> str:
        raw = json.dumps([adj.get(tv, []), self.auto_adjust_on(), date.today().isoformat()], separators=(",", ":"))
        return hashlib.md5(raw.encode()).hexdigest()[:12]

    # ---------- JSON Stores ----------
    def _mirror(self, src: Path, dst_name: str):
        bd = self.backup_dir
        if bd and src.exists():
            threading.Thread(target=_retry_copy, args=(src, bd / dst_name), daemon=True).start()

    def read_flags(self) -> dict:
        try:
            d = json.loads(self.flags_path.read_text(encoding="utf-8"))
            return {k: v for k, v in d.items() if v in COLORS and TV_RE.match(k)}
        except Exception:
            return {}

    def write_flags(self, d: dict):
        clean = {k: v for k, v in d.items() if v in COLORS and TV_RE.match(k)}
        _write_json_atomic(self.flags_path, clean)
        self._mirror(self.flags_path, "flags_latest.json")

    def clean_watchlists(self, d: dict) -> dict:
        out, seen = [], set()
        lists = d.get("lists", []) if isinstance(d, dict) else []
        for it in (lists if isinstance(lists, list) else [])[:MAX_LISTS]:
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

    def read_watchlists(self) -> dict:
        try:
            return self.clean_watchlists(json.loads(self.watch_path.read_text(encoding="utf-8")))
        except Exception:
            return {"lists": []}

    def write_watchlists(self, d: dict):
        clean = self.clean_watchlists(d)
        if self.watch_path.exists():
            try:
                shutil.copy2(self.watch_path, self.watch_path.with_suffix(".bak"))
            except OSError:
                pass
        _write_json_atomic(self.watch_path, clean)
        self._mirror(self.watch_path, "watchlists_latest.json")

    def clean_alerts(self, d: dict) -> dict:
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
                ref = it.get("ref") if typ == "hd" else None
                if typ == "hd" and ref not in ("sma", "zero"):
                    continue
                ad = str(it.get("ad") or "") if typ == "av" else ""
                if typ == "av" and not DATE_RE.match(ad):
                    continue
                vid = str(it.get("vid") or "")
                frm = str(it["from"])
                if not DATE_RE.match(frm):
                    continue
                cr = str(it.get("created", frm))[:10]
                pid = str(it.get("pid") or "")
                seen.add(aid)
                out.append({
                    "id": aid, "tv": tv, "type": typ, "tf": tf, "dir": dr,
                    "level": level, "ref": ref,
                    "live": bool(it.get("live")) and tf != "D",
                    "repeat": bool(it.get("repeat")),
                    "from": frm, "created": cr if DATE_RE.match(cr) else frm,
                    "pid": pid if ID_RE.match(pid) else None,
                    "ad": ad or None, "vid": vid if ID_RE.match(vid) else None,
                })
            except (KeyError, TypeError, ValueError):
                continue
        return {"alerts": out}

    def read_alerts(self) -> dict:
        try:
            return self.clean_alerts(json.loads(self.alerts_path.read_text(encoding="utf-8")))
        except Exception:
            return {"alerts": []}

    def write_alerts(self, d: dict):
        _write_json_atomic(self.alerts_path, self.clean_alerts(d))
        self._mirror(self.alerts_path, "alerts_latest.json")

    def read_alertlog(self) -> dict:
        try:
            d = json.loads(self.alertlog_path.read_text(encoding="utf-8"))
            ev = [e for e in d.get("events", []) if isinstance(e, dict) and "id" in e]
            st = d.get("state", {})
            return {"events": ev, "state": st if isinstance(st, dict) else {}}
        except Exception:
            return {"events": [], "state": {}}

    def write_alertlog(self, d: dict):
        _write_json_atomic(self.alertlog_path, d)

    def update_alertlog(self, body: dict):
        with self.log_lock:
            lg = self.read_alertlog()
            s = body.get("seen")
            for e in lg["events"]:
                if s == "all" or (isinstance(s, list) and e["id"] in s):
                    e["seen"] = True
            if body.get("purge"):
                lg["events"] = [e for e in lg["events"] if not e.get("seen")]
            self.write_alertlog(lg)

    def alerts_payload(self) -> dict:
        lg = self.read_alertlog()
        ev = sorted(lg["events"], key=lambda e: (str(e.get("date", "")), str(e.get("det", ""))), reverse=True)
        st = {k: {"done": v.get("done"), "upto": v.get("upto")} for k, v in lg["state"].items() if isinstance(v, dict)}
        return {"alerts": self.read_alerts()["alerts"], "events": ev, "state": st}

    def clean_pivots(self, d: dict) -> dict:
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

    def read_pivots(self) -> dict:
        try:
            return self.clean_pivots(json.loads(self.pivots_path.read_text(encoding="utf-8")))
        except Exception:
            return {"pivots": []}

    def write_pivots(self, d: dict):
        _write_json_atomic(self.pivots_path, self.clean_pivots(d))
        self._mirror(self.pivots_path, "pivots_latest.json")

    def clean_avwaps(self, d: dict) -> dict:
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

    def read_avwaps(self) -> dict:
        try:
            return self.clean_avwaps(json.loads(self.avwaps_path.read_text(encoding="utf-8")))
        except Exception:
            return {"avwaps": []}

    def write_avwaps(self, d: dict):
        _write_json_atomic(self.avwaps_path, self.clean_avwaps(d))
        self._mirror(self.avwaps_path, "avwaps_latest.json")

    def import_lists(self) -> list:
        files = sorted(
            p for p in self.lists_dir.iterdir()
            if p.is_file() and p.suffix.lower() in (".xlsx", ".xlsm", ".xls", ".csv", ".txt") and not p.name.startswith("~$")
        )
        if not files:
            return []
        wl, done, changed = self.read_watchlists(), [], False
        for p in files:
            name = re.sub(r"[\x00-\x1f]", "", p.stem).strip()[:NAME_MAX].strip()
            if not name:
                continue
            try:
                syms = read_symbols(p, self.default_exch)
            except Exception:
                continue
            if not syms:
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
            self.write_watchlists(wl)
        return done

    def industry_files(self):
        src = next((self.data_dir / n for n in IND_FILES if (self.data_dir / n).exists()), None)
        gp = self.data_dir / IND_GROUPS
        return src, (gp if gp.exists() else None)

    def read_industries(self):
        src, gp = self.industry_files()
        if src is None:
            return [], []
        raw = pd.read_excel(src, dtype=str) if src.suffix.lower() == ".xlsx" else pd.read_csv(src, dtype=str, encoding="utf-8-sig")
        cols = {str(c).strip().lower(): c for c in raw.columns}
        if "industry" not in cols or "symbol" not in cols:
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
            tv = tv_style("%s:%s" % (m.group(1) or self.default_exch, m.group(2)))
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

    def all_tracked_symbols(self, inds=None) -> tuple[list[str], dict]:
        flagged = list(self.read_flags().keys())
        wsyms = [t for l in self.read_watchlists()["lists"] for t in l["symbols"]]
        asyms = [a["tv"] for a in self.read_alerts()["alerts"]]
        psyms = [p["tv"] for p in self.read_pivots()["pivots"]]
        avsyms = [a["tv"] for a in self.read_avwaps()["avwaps"] if not a["tv"].startswith("IDX:")]
        if inds is None:
            inds, _ = self.read_industries()
        isyms = [s for l in inds for s in l["symbols"]] + avsyms

        allsyms = list(self.export_symbols)
        seen = set(allsyms)
        for t in flagged + wsyms + asyms + psyms + isyms:
            if t not in seen and not t.startswith("IDX:"):
                seen.add(t)
                allsyms.append(t)
        out_set = set(self.export_symbols)
        counts = {
            "flags": len(set(flagged) - out_set),
            "wl": len(set(wsyms) - out_set),
            "alerts": len(set(asyms) - out_set),
            "pivots": len(set(psyms) - out_set),
            "ind_av": len(set(isyms) - out_set),
        }
        return allsyms, counts

    # ---------- Fast SQLite reading ----------
    def load_prices_df(self, con: sqlite3.Connection, tv: str, adj: dict = None, auto: bool = None, log=None):
        if tv in self.idx_data:
            return self.idx_data[tv]["df"].copy(), []
        rows = con.execute("SELECT d, o, h, l, c, v FROM daily WHERE sym=? ORDER BY d", (tv,)).fetchall()
        if not rows:
            return None, []
        dates = [r[0] for r in rows]
        arr = np.array([[r[1], r[2], r[3], r[4], r[5]] for r in rows], dtype=np.float64)
        df = pd.DataFrame(arr, columns=["o", "h", "l", "c", "v"], index=pd.to_datetime(dates))
        adj = self.read_adjustments() if adj is None else adj
        auto = self.auto_adjust_on() if auto is None else auto
        return prepare_prices(df, tv, adj, auto, log)

    def invalidate_symbol(self, tv: str):
        with self.lock:
            self.chart_lru.pop(tv, None)
            self.summaries.pop(tv, None)
        con = self.open_db()
        try:
            con.execute("DELETE FROM metrics_cache WHERE sym=?", (tv,))
            con.commit()
        finally:
            con.close()

    def invalidate_all_charts(self):
        with self.lock:
            self.chart_lru.clear()

    def _log(self, msg: str, console: bool = True, phase: str = None, done: int = None, total: int = None):
        if console:
            print(msg, flush=True)
        st = self.sync_state
        if phase is not None:
            st["phase"] = phase
        if done is not None:
            st["done"] = done
        if total is not None:
            st["total"] = total
        st["message"] = msg
        logs = st.setdefault("logs", [])
        logs.append("[%s] %s" % (datetime.now().strftime("%H:%M:%S"), msg))
        if len(logs) > 120:
            del logs[:-120]

    # ---------- Authentic Fast Update Cache ----------
    def update_cache(self, symbols: list[str], full: bool = False, console: bool = True) -> list[dict]:
        con = self.open_db()
        try:
            overrides = self.read_overrides()
            last_deep = con.execute("SELECT v FROM meta WHERE k='deep_check'").fetchone()
            deep = not full and (last_deep is None or (date.today() - date.fromisoformat(last_deep[0])).days >= DEEP_EVERY)
            overlap, keep = (DEEP_DAYS, DEEP_DAYS) if deep else (OVERLAP_DAYS, 15)
            if deep:
                self._log("Deep split check: comparing last %d days with Yahoo (every %d days)." % (DEEP_DAYS, DEEP_EVERY), console, "download")

            row_cf = con.execute("SELECT v FROM meta WHERE k='clean_full'").fetchone()
            pend = set(json.loads(row_cf[0])) if row_cf else set()

            # Load known yf tickers in ONE query
            known_map = dict(con.execute("SELECT tv, yf FROM symbols").fetchall())

            # Load tails fast using raw sqlite3 cursor (no pd.read_sql_query overhead!)
            jobs = []
            for tv in symbols:
                known = known_map.get(tv)
                rows = con.execute("SELECT d, o, h, l, c, v FROM daily WHERE sym=? ORDER BY d DESC LIMIT ?", (tv, keep)).fetchall()
                if rows:
                    rows.reverse()
                    tail = pd.DataFrame(
                        [[r[1], r[2], r[3], r[4], r[5]] for r in rows],
                        columns=["o", "h", "l", "c", "v"],
                        index=pd.to_datetime([r[0] for r in rows]),
                    )
                else:
                    tail = None
                jobs.append({"tv": tv, "tail": tail, "known": known, "cands": candidates(tv, overrides), "full": full, "overlap": overlap})

            # Batch prefetch for all cached symbols
            if not full:
                todo = [j for j in jobs if j["known"] and j["tail"] is not None and len(j["tail"])]
                todo.sort(key=lambda j: j["tail"].index[-1])
                nb, got_n = (len(todo) + BATCH - 1) // BATCH, 0
                for b in range(nb):
                    chunk = todo[b * BATCH:(b + 1) * BATCH]
                    start = chunk[0]["tail"].index[-1].date() - timedelta(days=max(j["overlap"] for j in chunk))
                    names = list(dict.fromkeys(j["known"] for j in chunk))
                    try:
                        got = retry_call(lambda: batch_download(names, start), tries=2)
                    except Exception as e:
                        self._log("Batch %d/%d failed (%s). Using single downloads." % (b + 1, nb, str(e)[:70]), console, "download")
                        continue
                    hit = 0
                    for j in chunk:
                        if j["known"] in got:
                            j["pre"] = got[j["known"]]
                            got_n += 1
                            hit += 1
                    self._log("Batch %d/%d: %d of %d tickers received" % (b + 1, nb, hit, len(names)), console, "download", done=b + 1, total=max(1, nb))
                if todo:
                    self._log("Batch download: %d of %d symbols done in %d calls." % (got_n, len(todo), nb), console, "download")

            start_full = date.today() - timedelta(days=365 * HISTORY_YEARS)

            def _process(job):
                if job.get("pre") is None:
                    time.sleep(0.12)
                tv, tail, known = job["tv"], job["tail"], job["known"]
                have_cache = tail is not None and len(tail) > 0 and not job["full"]
                res = {"tv": tv, "yf": known, "df": None, "replace": bool(job["full"]), "note": "", "error": None, "fresh": False}
                cands = [known] if (have_cache and known) else ([known] if known else []) + [c for c in job["cands"] if c != known]
                for yfs in cands:
                    try:
                        if have_cache:
                            if job.get("pre") is not None and yfs == known:
                                df = job["pre"]
                            else:
                                st = tail.index[-1].date() - timedelta(days=job["overlap"])
                                df = retry_call(lambda: fetch_yahoo(yfs, st))
                        else:
                            df = retry_call(lambda: fetch_yahoo(yfs, start_full))
                    except Exception as e:
                        res["error"] = str(e)[:150]
                        continue
                    if df is None or len(df) == 0:
                        res["error"] = "no data returned"
                        continue
                    res["yf"], res["error"] = yfs, None
                    if have_cache and adjusted_mismatch(tail, df):
                        try:
                            full_df = retry_call(lambda: fetch_yahoo(yfs, start_full))
                            if len(full_df) > 0:
                                df, res["replace"] = full_df, True
                                res["note"] = "history rebuilt (split or bonus detected)"
                        except Exception as e:
                            res["note"] = "split suspected, rebuild failed: %s" % str(e)[:80]
                    if have_cache and not res["replace"]:
                        df = df[df.index >= pd.Timestamp(tail.index[-1].date() - timedelta(days=OVERLAP_DAYS))]
                    if not have_cache and not res["note"]:
                        base = tv.split(":", 1)[1]
                        if yfs not in (base + ".NS", base + ".BO"):
                            res["note"] = "mapped to %s" % yfs
                        elif tv.startswith("NSE:") and yfs.endswith(".BO"):
                            res["note"] = "NSE ticker not found, using BSE (%s)" % yfs
                        elif tv.startswith("BSE:") and yfs.endswith(".NS"):
                            res["note"] = "BSE ticker not found, using NSE (%s)" % yfs
                    res["df"] = df
                    res["fresh"] = not have_cache or res["replace"]
                    return res
                return res

            issues, n_ok, n_fail = [], 0, 0
            now_str = datetime.now().strftime("%Y-%m-%d %H:%M")
            existing_counts = dict(con.execute("SELECT sym, COUNT(*) FROM daily GROUP BY sym").fetchall())
            dirty = 0

            with ThreadPoolExecutor(max_workers=self.workers) as ex:
                for i, res in enumerate(ex.map(_process, jobs), 1):
                    tv, df = res["tv"], res["df"]
                    if df is None:
                        n_fail += 1
                        had = existing_counts.get(tv, 0)
                        msg = "download failed (%s)" % (res["error"] or "unknown")
                        issues.append({
                            "tv": tv,
                            "kind": "failed" if had else "unmapped",
                            "msg": msg + (", showing cached data" if had else ", no data at all"),
                        })
                        if console:
                            print("[%4d/%d] %-18s FAILED  %s" % (i, len(jobs), tv, msg))
                        continue
                    if res["replace"]:
                        con.execute("DELETE FROM daily WHERE sym=?", (tv,))
                    con.executemany(
                        "INSERT OR REPLACE INTO daily VALUES (?,?,?,?,?,?,?)",
                        [(tv, d.strftime("%Y-%m-%d"), float(r.o), float(r.h), float(r.l), float(r.c), float(r.v)) for d, r in df.iterrows()],
                    )
                    con.execute("INSERT OR REPLACE INTO symbols VALUES (?,?,?)", (tv, res["yf"], now_str))
                    con.execute("DELETE FROM metrics_cache WHERE sym=?", (tv,))
                    if res["fresh"]:
                        pend.add(tv)
                    n_ok += 1
                    dirty += 1
                    if res["note"]:
                        issues.append({"tv": tv, "kind": "note", "msg": res["note"]})
                    if dirty >= 50:
                        if pend:
                            con.execute("INSERT OR REPLACE INTO meta VALUES ('clean_full', ?)", (json.dumps(sorted(pend)),))
                        con.commit()
                        dirty = 0
                    if i % 25 == 0 or i == len(jobs):
                        self._log("Saved %d/%d symbols (%d ok, %d failed)" % (i, len(jobs), n_ok, n_fail), False, "saving", done=i, total=len(jobs))
                    if console and (res["fresh"] or res["note"] or i % 100 == 0 or i == len(jobs)):
                        print("[%4d/%d] %-18s ok  %-16s %s" % (i, len(jobs), tv, res["yf"], res["note"]))

            if pend:
                con.execute("INSERT OR REPLACE INTO meta VALUES ('clean_full', ?)", (json.dumps(sorted(pend)),))
            if deep or full:
                con.execute("INSERT OR REPLACE INTO meta VALUES ('deep_check', ?)", (date.today().isoformat(),))
            con.commit()
            self._log("Download finished: %d ok, %d failed." % (n_ok, n_fail), console, "saving", done=len(jobs), total=len(jobs))
            return issues
        finally:
            con.close()

    # ---------- Full Preparation Pipeline (Fast, Single-Pass Metrics Cache) ----------
    def prepare_workspace(self, fetch: bool = True, full: bool = False, console: bool = True, run_backup: bool = False, background_backup: bool = False):
        t0 = time.time()
        issues = []

        try:
            imported = self.import_lists()
            if imported:
                self._log("Lists from %s: %s" % (self.lists_dir.name, ", ".join("%s (%d)" % x for x in imported)), console, "lists")
        except Exception as ex:
            self._log("List import failed: %s" % ex, console)

        inds = []
        try:
            inds, imiss = self.read_industries()
            if inds:
                self._log("Industries: %d groups, %d stocks" % (len(inds), sum(len(l["symbols"]) for l in inds)), console, "lists")
            if imiss and console:
                print("Industries without short name in %s: %s" % (IND_GROUPS, ", ".join(imiss[:10])))
        except Exception as ex:
            self._log("Industry import failed: %s" % ex, console)

        allsyms, extra_counts = self.all_tracked_symbols(inds=inds)
        if len(allsyms) > len(self.export_symbols):
            self._log(
                "Tracked stocks outside export: %d (flags %d, watchlists %d, alerts %d, pivots %d, ind/AVWAP %d)."
                % (len(allsyms) - len(self.export_symbols), extra_counts["flags"], extra_counts["wl"], extra_counts["alerts"], extra_counts["pivots"], extra_counts["ind_av"]),
                console,
            )

        if fetch:
            con = self.open_db()
            try:
                have = con.execute("SELECT v FROM meta WHERE k='history_years'").fetchone()
            finally:
                con.close()
            do_full = full or have is None or have[0] != str(HISTORY_YEARS)
            if do_full and not full:
                self._log("History depth set to %d years: one-time full download." % HISTORY_YEARS, console)
            issues = self.update_cache(allsyms, full=do_full, console=console)
            if not any(i["kind"] == "failed" for i in issues):
                con = self.open_db()
                try:
                    con.execute("INSERT OR REPLACE INTO meta VALUES ('history_years', ?)", (str(HISTORY_YEARS),))
                    con.commit()
                finally:
                    con.close()

            con = self.open_db()
            try:
                self._log("Cleaning bogus flat holiday candles...", console, "clean")
                n_hol = clean_holidays(con)
                if n_hol:
                    self._log("Cleaned %d bogus holiday candles." % n_hol, console, "clean")
            finally:
                con.close()

        self.invalidate_all_charts()

        # Incremental metrics_cache refresh (fast: only computes symbols whose latest date or adjustments changed!)
        self._log("Refreshing screener metrics cache...", console, "metrics")
        metric_issues = self._refresh_metrics(allsyms, console=console)
        issues.extend(metric_issues)

        # Build equal-weight IDX & Industry indices
        self._log("Building equal-weight indices and industries...", console, "indices")
        idx_notes = self.rebuild_indices(inds=inds)
        issues.extend(idx_notes)
        ni = sum(1 for v in self.idx_data.values() if v.get("g") != "ind")
        nd = sum(1 for v in self.idx_data.values() if v.get("g") == "ind")
        if ni or nd:
            self._log("Indices ready: %d IDX, %d industries." % (ni, nd), console, "indices")

        # Refresh pivots & replay alerts on finished daily bars
        self._log("Refreshing pivots and checking alerts...", console, "alerts")
        self.refresh_pivots()
        n_al, new_al = self.check_alerts()
        if n_al:
            self._log("Alerts: %d set, %d new trigger%s (finished daily bars)" % (n_al, len(new_al), "" if len(new_al) == 1 else "s"), console, "alerts")
            if console:
                for e in new_al:
                    print("  %-18s %s" % (e["tv"], alert_text(e)))

        with self.lock:
            self.issues = issues

        elapsed = time.time() - t0
        self._log(
            "Ready in %.1fs (%d symbols cached, as of %s)." % (elapsed, len(self.summaries), self.market_asof or "n/a"),
            console,
            "done",
            done=len(allsyms),
            total=len(allsyms),
        )

        # Print cliff copy block to console if any (same helpful console UX as v11)
        if console:
            self._print_console_report(issues)

        if run_backup and self.backup_dir:
            if background_backup:
                def _bg_bak():
                    try:
                        bdir = self.do_backup()
                        self._log("Backup saved in %s" % bdir, True)
                    except Exception as e:
                        self._log("Backup FAILED: %s" % e, True)
                threading.Thread(target=_bg_bak, daemon=True).start()
            else:
                try:
                    bdir = self.do_backup()
                    self._log("Backup saved in %s" % bdir, console, "backup")
                except Exception as e:
                    self._log("Backup FAILED: %s" % e, console)

    def _print_console_report(self, issues: list[dict]):
        bad = [i for i in issues if i["kind"] not in ("note", "check")]
        if bad:
            print("Issues (%d) - see Issues button in Chartview:" % len(bad))
            for i in bad[:15]:
                print("  %-18s %-9s %s" % (i["tv"], i["kind"], i["msg"]))
        chk = [i for i in issues if i["kind"] == "check" and i.get("cliff")]
        if chk:
            print("\nPossible unadjusted corporate actions: %d (one-day fall >= %d%%)." % (len(chk), round(CLIFF_DROP * 100)))
            print("You can fix these in one click inside the Issues drawer, or paste into %s:" % self.adj_path)
            print("----- copy from here -----")
            for i in chk:
                print("%s,fell %.0f%%" % (i["cliff"], i["pct"]))
            print("----- to here -----")

    def _refresh_metrics(self, symbols: list[str], console: bool = False) -> list[dict]:
        """Load cached summaries from SQLite in <50ms; compute ONLY missing/updated symbols."""
        con = self.open_db()
        issues = []
        try:
            adj = self.read_adjustments()
            auto = self.auto_adjust_on()
            today = date.today()

            # One query: load existing metrics_cache
            cached = {}
            for sym, ld, sig, sj in con.execute("SELECT sym, last_d, adj_sig, summary_json FROM metrics_cache"):
                cached[sym] = (ld, sig, sj)

            # One query: get actual MAX(d) per symbol in daily table
            db_max = dict(con.execute("SELECT sym, MAX(d) FROM daily GROUP BY sym").fetchall())
            yf_map = dict(con.execute("SELECT tv, yf FROM symbols").fetchall())

            # Determine market_asof from DB
            market_last = max((d for d in db_max.values() if d), default="")
            if market_last:
                self.market_asof = market_last

            to_compute = []
            loaded_summaries = {}
            for tv in symbols:
                ld = db_max.get(tv)
                if not ld:
                    issues.append({"tv": tv, "kind": "unmapped", "msg": "no data in cache"})
                    continue
                sig = self._adj_sig(tv, adj)
                hit = cached.get(tv)
                if hit and hit[0] == ld and hit[1] == sig:
                    try:
                        loaded_summaries[tv] = json.loads(hit[2])
                        continue
                    except Exception:
                        pass
                to_compute.append((tv, ld, sig))

            # Also keep any other cached summaries loaded for instant watchlist/flag switching
            for sym, (_, _, sj) in cached.items():
                if sym not in loaded_summaries:
                    try:
                        loaded_summaries[sym] = json.loads(sj)
                    except Exception:
                        pass

            if to_compute:
                self._log("Computing indicators for %d updated/new symbols (skipping %d cached)..." % (len(to_compute), len(symbols) - len(to_compute)), console, "metrics", done=0, total=len(to_compute))
                batch_rows = []
                for idx_i, (tv, ld, sig) in enumerate(to_compute, 1):
                    alog = []
                    df, cliffs = self.load_prices_df(con, tv, adj, auto, alog)
                    if df is None or len(df) == 0:
                        continue
                    _, summary = compute_symbol(df, tv, yf_map.get(tv, ""), today, need_chart=False)
                    loaded_summaries[tv] = summary
                    batch_rows.append((tv, summary["last_day"], sig, json.dumps(summary, separators=(",", ":"))))

                    for ex_, fac_, ok_ in alog:
                        if ok_:
                            issues.append({"tv": tv, "kind": "note", "msg": "prices before %s x %.3f (price_adjustments.csv)" % (ex_, fac_)})
                        else:
                            issues.append({"tv": tv, "kind": "check", "stale": "%s,%s,%g" % (tv, ex_, fac_), "msg": "price_adjustments.csv line %s,%s,%g NOT applied (no gap found). Delete it." % (tv, ex_, fac_)})
                    for d_, pct_, fac_ in cliffs:
                        line_ = "%s,%s,%.3f" % (tv, d_, fac_)
                        if auto:
                            issues.append({"tv": tv, "kind": "note", "msg": "1-day fall of %.0f%% on %s auto-adjusted (x%.3f)" % (-pct_, d_, fac_)})
                        elif self.market:
                            issues.append({"tv": tv, "kind": "note", "cliff": line_, "tv_sym": tv, "ex": str(d_), "fac": fac_, "pct": -pct_, "msg": "Price fell %.0f%% on %s (US news or corporate action)." % (-pct_, d_)})
                        else:
                            issues.append({"tv": tv, "kind": "check", "cliff": line_, "tv_sym": tv, "ex": str(d_), "fac": fac_, "pct": -pct_, "msg": "Price fell %.0f%% on %s. Possible unadjusted demerger, split or bonus." % (-pct_, d_)})

                    if idx_i % 50 == 0 or idx_i == len(to_compute):
                        con.executemany("INSERT OR REPLACE INTO metrics_cache VALUES (?,?,?,?)", batch_rows)
                        con.commit()
                        batch_rows.clear()
                        self._log("Metrics %d/%d" % (idx_i, len(to_compute)), False, "metrics", done=idx_i, total=len(to_compute))

            # Stale symbol check
            if market_last:
                ml_date = date.fromisoformat(market_last)
                for tv in symbols:
                    ld = db_max.get(tv)
                    if ld and (ml_date - date.fromisoformat(ld)).days > STALE_DAYS:
                        issues.append({"tv": tv, "kind": "stale", "msg": "last candle is %s, market data goes to %s" % (ld, market_last)})

            with self.lock:
                self.summaries.update(loaded_summaries)
            return issues
        finally:
            con.close()

    def get_chart_local(self, tv: str, con: sqlite3.Connection = None):
        """Serve full 4-TF chart purely from local SQLite + 256-chart LRU cache. NEVER touches Yahoo."""
        with self.lock:
            if tv in self.chart_lru:
                self.chart_lru.move_to_end(tv)
                return self.chart_lru[tv]

        own_con = con is None
        if own_con:
            con = self.open_db()
        try:
            adj = self.read_adjustments()
            auto = self.auto_adjust_on()
            df, _ = self.load_prices_df(con, tv, adj, auto)
            if df is None or len(df) == 0:
                return None
            row = con.execute("SELECT yf FROM symbols WHERE tv=?", (tv,)).fetchone()
            yf_sym = row[0] if row else ""
            av_anchors = [a for a in self.read_avwaps()["avwaps"] if a["tv"] == tv]
            idx_meta = self.idx_data.get(tv)
            chart, summary = compute_symbol(df, tv, yf_sym, date.today(), av_anchors=av_anchors, idx_meta=idx_meta, need_chart=True)

            with self.lock:
                self.summaries[tv] = summary
                self.chart_lru[tv] = chart
                if len(self.chart_lru) > self.chart_lru_max:
                    self.chart_lru.popitem(last=False)
            return chart
        finally:
            if own_con:
                con.close()

    # ---------- Equal-weight Indices & Industries ----------
    def rebuild_indices(self, inds=None) -> list[dict]:
        con = self.open_db()
        notes, out = [], {}
        try:
            adj, auto, today = self.read_adjustments(), self.auto_adjust_on(), date.today()
            if inds is None:
                inds, _ = self.read_industries()
            up = 1.0 / (1.0 - CLIFF_DROP) - 1.0
            todo = [
                (l, l["name"][len(IDX_PREFIX):].strip() or l["name"], "IDX:", "idx")
                for l in self.read_watchlists()["lists"]
                if l["name"].upper().startswith(IDX_PREFIX.upper())
            ]
            todo += [(l, l["name"], IND_PREFIX, "ind") for l in inds]
            if not todo:
                with self.lock:
                    self.idx_data = {}
                return []

            need = {}
            for l, *_ in todo:
                for s in l["symbols"]:
                    need[s] = need.get(s, 0) + 1

            cache, b10 = {}, {}
            for l, name, pre, grp in todo:
                tv = pre + (re.sub(r"[^A-Z0-9]+", "_", name.upper()).strip("_") or "X")
                while tv in out:
                    tv += "_2"
                mem = {}
                for s in l["symbols"]:
                    if s not in cache:
                        df, _ = self.load_prices_df(con, s, adj, auto)
                        cache[s] = df
                    if cache[s] is not None and len(cache[s]) > 1:
                        mem[s] = cache[s]
                    need[s] -= 1
                    if need[s] <= 0:
                        cache.pop(s, None)
                if len(mem) < IDX_MIN:
                    notes.append({"tv": tv, "kind": "note", "msg": "index %s not built: %d of %d members have data (%d needed)." % (name, len(mem), len(l["symbols"]), IDX_MIN)})
                    continue
                C = pd.DataFrame({s: d["c"] for s, d in mem.items()}).sort_index()
                P = C.ffill().shift(1)
                R = {k: pd.DataFrame({s: d[k] for s, d in mem.items()}).reindex(C.index) / P - 1.0 for k in ("o", "h", "l", "c")}
                ok = C.notna() & P.notna() & (R["c"] > -CLIFF_DROP) & (R["c"] < up)
                n = ok.sum(axis=1).to_numpy()
                hit = np.nonzero(n >= max(IDX_MIN, math.ceil(0.5 * len(mem))))[0]
                if not len(hit):
                    continue
                use = (np.arange(len(n)) >= hit[0]) & (n >= IDX_MIN)
                m = {k: R[k].where(ok).mean(axis=1).to_numpy()[use] for k in R}
                c_arr = 1000.0 * np.cumprod(1.0 + m["c"])
                pc = np.r_[1000.0, c_arr[:-1]]
                o_arr, h_arr, lo_arr = pc * (1.0 + m["o"]), pc * (1.0 + m["h"]), pc * (1.0 + m["l"])
                v_arr = (C * pd.DataFrame({s: d["v"] for s, d in mem.items()}).reindex(C.index)).where(ok).sum(axis=1).to_numpy()[use]
                df = pd.DataFrame(
                    {"o": o_arr, "h": np.maximum.reduce([o_arr, h_arr, c_arr]), "l": np.minimum.reduce([o_arr, lo_arr, c_arr]), "c": c_arr, "v": v_arr},
                    index=C.index[use],
                )
                above = 0
                for s, d in mem.items():
                    if s not in b10:
                        w = resample_ohlcv(d, "W", today)[0]["c"]
                        b10[s] = int(w.iat[-1] > w.ewm(span=10, adjust=False).mean().iat[-1])
                    above += b10[s]
                meta = {"df": df, "name": name, "list": l["name"], "n": len(mem), "br": [above, len(mem)], "g": grp, "mem": list(mem)}
                out[tv] = meta
                _, summary = compute_symbol(df, tv, "", today, idx_meta=meta, need_chart=False)
                with self.lock:
                    self.summaries[tv] = summary
                    self.chart_lru.pop(tv, None)

            with self.lock:
                self.idx_data = out
            return notes
        finally:
            con.close()

    # ---------- Pivots & Alerts ----------
    def refresh_pivots(self):
        pv = self.read_pivots()
        if not pv["pivots"]:
            return
        con = self.open_db()
        try:
            adj, auto = self.read_adjustments(), self.auto_adjust_on()
            frames, moved = {}, False
            for p in pv["pivots"]:
                if p["tv"] not in frames:
                    df, _ = self.load_prices_df(con, p["tv"], adj, auto)
                    frames[p["tv"]] = df
                df = frames[p["tv"]]
                lv = pivot_level(df, p["tf"], p["d"]) if df is not None else None
                if lv and abs(lv - p["lv"]) > 1e-6:
                    p["lv"], moved = lv, True
            if moved:
                self.write_pivots(pv)
            lvs = {p["id"]: p["lv"] for p in pv["pivots"]}
            al, hit = self.read_alerts(), False
            for a in al["alerts"]:
                if a.get("pid") in lvs and a["level"] != lvs[a["pid"]]:
                    a["level"], hit = lvs[a["pid"]], True
            if hit:
                self.write_alerts(al)
        finally:
            con.close()

    def check_alerts(self) -> tuple[int, list]:
        today = date.today()
        al = self.read_alerts()["alerts"]
        if not al:
            return 0, []
        con = self.open_db()
        new, frames = [], {}
        try:
            adj, auto = self.read_adjustments(), self.auto_adjust_on()
            with self.log_lock:
                lg = self.read_alertlog()
                st, have = lg["state"], {e["id"] for e in lg["events"]}
                al_ids = {a["id"] for a in al}
                for k in [k for k in st if k not in al_ids]:
                    del st[k]
                for a in al:
                    s = st.setdefault(a["id"], {})
                    if s.get("done"):
                        continue
                    if a["tv"] not in frames:
                        df, _ = self.load_prices_df(con, a["tv"], adj, auto)
                        frames[a["tv"]] = df
                    df = frames[a["tv"]]
                    if df is None or len(df) == 0:
                        continue
                    fin = df if bar_final(df.index[-1].date(), self.market) else df.iloc[:-1]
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
                        new.append({
                            "id": eid, "aid": a["id"], "tv": a["tv"], "type": a["type"], "tf": a["tf"], "dir": a["dir"],
                            "level": a["level"], "ref": a.get("ref"), "ad": a.get("ad"), "live": a["live"],
                            "date": d.isoformat(), "val": round(v, 2) if a["type"] != "hd" else float("%.4g" % v),
                            "det": today.isoformat(), "seen": False,
                        })
                    s["upto"] = alert_progress(fin, a)
                    if evs and not a["repeat"]:
                        s["done"] = evs[0][0].isoformat()
                ev = lg["events"] + new
                lg["events"] = [e for e in ev if not e.get("seen")] + [e for e in ev if e.get("seen")][-LOG_KEEP:]
                self.write_alertlog(lg)
            return len(al), new
        finally:
            con.close()

    def query_avwap(self, tv: str, tf: str, d: str, how: str):
        if not TV_RE.match(tv) or tf not in ("D", "W", "M", "Q") or not DATE_RE.match(d) or how not in ("day", "hi", "lo"):
            return None
        con = self.open_db()
        try:
            df, _ = self.load_prices_df(con, tv)
            if df is None or len(df) == 0:
                return None
            i0 = avwap_anchor(df, tf, d, how)
            if i0 is None:
                return None
            r = df.iloc[i0]
            src = (r["h"] + r["l"] + r["c"]) / 3.0 if AV_SRC == "hlc3" else (r["o"] + r["h"] + r["l"] + r["c"]) * 0.25
            return {"d": df.index[i0].strftime("%Y-%m-%d"), "src": round(float(src), 2), "rows": avwap_rows(df, i0)}
        finally:
            con.close()

    # ---------- Instant Backend View + Filter + Sort ----------
    def get_view_symbols(self, view: str, wl_name: str = "", flag_color: str = "all", alv: str = "new", mem_tv: str = "") -> list[str]:
        if view == "list":
            return [tv for tv in self.export_symbols if tv in self.summaries]
        if view == "flag":
            fl = self.read_flags()
            syms = [tv for tv, c in fl.items() if tv in self.summaries and (flag_color == "all" or c == flag_color)]
            if flag_color == "all":
                syms.sort(key=lambda tv: COLORS.index(fl[tv]))
            return syms
        if view == "wl":
            wls = self.read_watchlists()["lists"]
            match = next((l for l in wls if l["name"] == wl_name), None)
            return [tv for tv in (match["symbols"] if match else []) if tv in self.summaries]
        if view in ("idx", "ind"):
            return [tv for tv, meta in self.idx_data.items() if (meta.get("g") == "ind") == (view == "ind")]
        if view == "mem":
            meta = self.idx_data.get(mem_tv)
            return [tv for tv in (meta["mem"] if meta and "mem" in meta else []) if tv in self.summaries]
        if view == "alert":
            al = self.read_alerts()["alerts"]
            ev = self.read_alertlog()["events"]
            un, any_d = {}, {}
            for e in ev:
                tv, dt = e["tv"], e.get("date", "")
                if tv not in any_d or dt > any_d[tv]:
                    any_d[tv] = dt
                if not e.get("seen") and (tv not in un or dt > un[tv]):
                    un[tv] = dt
            for a in al:
                any_d.setdefault(a["tv"], "")
            keys = [t for t in (any_d if alv == "all" else un).keys() if t in self.summaries]
            keys.sort(key=lambda t: (un.get(t, ""), any_d.get(t, "")), reverse=True)
            return keys
        return [tv for tv in self.export_symbols if tv in self.summaries]

    def _filter_on(self, f: dict) -> bool:
        if not f:
            return False
        return bool(
            (f.get("eon") and f.get("elen"))
            or f.get("aon")
            or f.get("ion")
            or f.get("hds")
            or f.get("hdz")
            or f.get("ron")
            or f.get("ton")
            or (f.get("son") and len(f.get("slen") or []) > 1)
            or f.get("aton")
            or f.get("won")
            or f.get("rson")
            or f.get("hson")
        )

    def _passes(self, s: dict, f: dict) -> bool:
        tfs = s.get("tf") or {}
        if f.get("eon") and f.get("elen"):
            x = tfs.get(f.get("etf", "D"))
            if not x:
                return False
            arr = x["hc"] if f.get("esrc") == "ha" else x["cc"]
            if not arr:
                return False
            p = arr[-1]
            for n in f["elen"]:
                ev = x["e"].get(str(n))
                if not ev or ev[-1] is None or not (p > ev[-1]):
                    return False

        if f.get("aon"):
            alen = int(f.get("alen", ADR_LEN))
            if alen == ADR_LEN:
                a = s.get("adr20")
            else:
                hlr = s.get("hlr") or []
                if len(hlr) < alen:
                    return False
                sub = [v for v in hlr[-alen:] if v is not None]
                a = 100.0 * (sum(sub) / len(sub) - 1.0) if len(sub) == alen else None
            if a is None or a < float(f.get("amin", 2.5)):
                return False

        if f.get("ton"):
            tv_val = s.get("tight")
            if tv_val is None or tv_val > float(f.get("tmax", 0.6)):
                return False

        if f.get("son") and len(f.get("slen") or []) > 1:
            x = tfs.get(f.get("stf", "D"))
            if not x:
                return False
            L = sorted(int(n) for n in f["slen"])
            sdir = f.get("sdir", "up")
            for k in range(1, len(L)):
                ea, eb = x["e"].get(str(L[k - 1])), x["e"].get(str(L[k]))
                if not ea or not eb or ea[-1] is None or eb[-1] is None:
                    return False
                if sdir == "up" and not (ea[-1] > eb[-1]):
                    return False
                if sdir != "up" and not (ea[-1] < eb[-1]):
                    return False

        if f.get("aton"):
            atr = f.get("atr", "b10")
            if s.get("ath") is None:
                return False
            if atr.startswith("b"):
                n = float(atr[1:])
                if s.get("dath") is None or s["dath"] < -n:
                    return False
            else:
                attf = f.get("attf", "W")
                p = (s.get("path") or {}).get(attf)
                if not p:
                    return False
                if atr == "at":
                    x = tfs.get(attf)
                    if not x or not x["ch"] or not (x["ch"][-1] > p):
                        return False
                else:
                    n = float(atr[1:])
                    val = (s["last"] / p - 1.0) * 100.0
                    if not (0.0 <= val <= n):
                        return False

        if f.get("won"):
            wr = f.get("wr", "b10")
            n = float(wr[1:])
            if s.get("pct_52wh") is None or s["pct_52wh"] < -n:
                return False

        if f.get("rson"):
            x = tfs.get(f.get("rstf", "W"))
            if not x or not x["r"]:
                return False
            idx = -1 - (1 if (not f.get("rsrun", True) and x["f"]) else 0)
            if abs(idx) > len(x["r"]):
                return False
            v = x["r"][idx]
            if v is None:
                return False
            if f.get("rsd") == "pos" and not (v > 0):
                return False
            if f.get("rsd") != "pos" and not (v <= 0):
                return False

        if f.get("hson"):
            x = tfs.get(f.get("hstf", "W"))
            if not x or not x["hd"]:
                return False
            d, m = x["hd"][-1], x["hs"][-1]
            if d is None:
                return False
            hsd = f.get("hsd", "neg")
            if hsd == "pos" and not (d > 0):
                return False
            elif hsd == "neg" and not (d <= 0):
                return False
            elif hsd == "asma" and (m is None or not (d > m)):
                return False
            elif hsd == "bsma" and (m is None or not (d <= m)):
                return False

        if f.get("ion"):
            x = tfs.get(f.get("itf", "D"))
            if not x:
                return False
            ib_str = x["ibh"] if f.get("isrc") == "ha" else x["ib"]
            pos = len(ib_str) - 1 - int(f.get("ida", 0))
            if pos < 0 or ib_str[pos] != "1":
                return False

        if f.get("hds") or f.get("hdz"):
            x = tfs.get(f.get("htf", "W"))
            if not x:
                return False
            j = len(x["hd"]) - 1 - int(f.get("hda", 0))
            if j < 1:
                return False
            hd0, hd1, hs0, hs1 = x["hd"][j - 1], x["hd"][j], x["hs"][j - 1], x["hs"][j]
            if hd0 is None or hd1 is None or hs0 is None or hs1 is None:
                return False
            if f.get("hds") and not (hd0 <= hs0 and hd1 > hs1):
                return False
            if f.get("hdz") and not (hd0 <= 0 and hd1 > 0):
                return False

        if f.get("ron"):
            x = tfs.get(f.get("rtf", "W"))
            if not x:
                return False
            j = len(x["r"]) - 1 - (1 if (not f.get("rrun", True) and x["f"]) else 0) - int(f.get("rda", 0))
            if j < 1:
                return False
            b, a = x["r"][j - 1], x["r"][j]
            if a is None or b is None:
                return False
            if f.get("rdir") == "above" and not (b <= 0 and a > 0):
                return False
            if f.get("rdir") != "above" and not (b > 0 and a <= 0):
                return False

        return True

    def query_view(self, view: str, wl: str, fc: str, alv: str, mem: str, flt: dict, sort_spec: str) -> dict:
        raw_syms = self.get_view_symbols(view, wl, fc, alv, mem)
        tot = len(raw_syms)
        f_on = self._filter_on(flt)
        matched = [tv for tv in raw_syms if self._passes(self.summaries[tv], flt)] if f_on else list(raw_syms)

        if sort_spec and ":" in sort_spec:
            k, d = sort_spec.split(":", 1)
            rev = (int(d) if d in ("1", "-1") else -1) == -1
            orig_idx = {tv: i for i, tv in enumerate(matched)}

            def sort_val(tv):
                s = self.summaries.get(tv)
                if not s:
                    return None
                if k == "az":
                    return s["s"].lower()
                if k == "p1d":
                    return s.get("chg")
                if k in ("p1w", "p1m", "p3m", "p6m", "p1y"):
                    idx = ("p1w", "p1m", "p3m", "p6m", "p1y").index(k)
                    p = s.get("perf") or []
                    return p[idx] if idx < len(p) else None
                if k == "h52":
                    return s.get("pct_52wh")
                if k == "ath":
                    return s.get("dath")
                if k == "adr":
                    return s.get("adr20")
                if k == "tr":
                    return s.get("tight")
                return None

            valid, missing = [], []
            for tv in matched:
                v = sort_val(tv)
                if v is None:
                    missing.append(tv)
                else:
                    valid.append((v, orig_idx[tv], tv))

            if k == "az":
                valid.sort(key=lambda x: x[0], reverse=rev)
            else:
                valid.sort(key=lambda x: (x[0], -x[1] if rev else x[1]), reverse=rev)
            matched = [x[2] for x in valid] + missing

        return {
            "symbols": matched,
            "total": tot,
            "matched": len(matched),
            "filter_on": f_on,
            "names": {tv: self.summaries[tv]["s"] for tv in matched if tv in self.summaries},
        }

    # ---------- Background Sync EOD (triggered from UI) ----------
    def start_ui_sync(self, full: bool = False, backup: bool = True, new_export_only: list[str] = None) -> bool:
        with self.lock:
            if self.sync_state.get("running"):
                return False
            self.sync_state = {"running": True, "phase": "starting", "done": 0, "total": 0, "message": "Starting Sync EOD...", "logs": []}

        def _worker():
            try:
                if new_export_only is not None:
                    self._log("Downloading %d new symbols from uploaded export..." % len(new_export_only), False, "download", 0, len(new_export_only))
                    if new_export_only:
                        self.update_cache(new_export_only, full=False, console=False)
                        con = self.open_db()
                        try:
                            clean_holidays(con)
                        finally:
                            con.close()
                    self._refresh_metrics(self.export_symbols, console=False)
                    self._log("Export ready (%d symbols)." % len(self.export_symbols), False, "done", len(new_export_only), len(new_export_only))
                else:
                    self.prepare_workspace(fetch=True, full=full, console=False, run_backup=backup, background_backup=False)
            except Exception as e:
                self._log("Sync error: %s" % e, False, "error")
            finally:
                with self.lock:
                    self.sync_state["running"] = False

        threading.Thread(target=_worker, daemon=True).start()
        return True

    # ---------- Backup, Restore & RSI Audit ----------
    def do_backup(self) -> str:
        bdir = self.backup_dir
        if not bdir:
            raise RuntimeError("No usable backup_dir in config.json (check Google Drive).")
        keep = max(1, int(load_config().get("backup_keep", 5)))
        stamp = date.today().isoformat()

        if self.db_path.exists():
            snap = self.data_dir / "snapshot.tmp"
            src, dst = sqlite3.connect(str(self.db_path)), sqlite3.connect(str(snap))
            try:
                src.backup(dst)
            finally:
                dst.close()
                src.close()
            part = bdir / ("prices_%s.sqlite.gz.part" % stamp)
            final = bdir / ("prices_%s.sqlite.gz" % stamp)
            with open(snap, "rb") as f, gzip.open(part, "wb", compresslevel=1) as g:
                shutil.copyfileobj(f, g, 1 << 20)
            for attempt in range(6):
                try:
                    part.replace(final)
                    break
                except PermissionError:
                    if attempt == 5:
                        raise
                    time.sleep(5)
            snap.unlink(missing_ok=True)
            for old in sorted(bdir.glob("prices_*.sqlite.gz"))[:-keep]:
                try:
                    old.unlink()
                except OSError:
                    pass

        for p, base, keep_n in (
            (self.flags_path, "flags", 30),
            (self.watch_path, "watchlists", 30),
            (self.alerts_path, "alerts", 30),
            (self.pivots_path, "pivots", 30),
            (self.avwaps_path, "avwaps", 30),
        ):
            if p.exists():
                _retry_copy(p, bdir / ("%s_latest.json" % base))
                _retry_copy(p, bdir / ("%s_%s.json" % (base, stamp)))
                for old in sorted(bdir.glob("%s_2*.json" % base))[:-keep_n]:
                    try:
                        old.unlink()
                    except OSError:
                        pass

        for p, nm in ((self.alertlog_path, "alert_log_latest.json"), (self.adj_path, "price_adjustments.csv")):
            if p.exists():
                _retry_copy(p, bdir / nm)
        for ov in (self.overrides_path, self.overrides_fallback):
            if ov and ov.exists():
                _retry_copy(ov, bdir / "symbol_overrides.csv")
                break
        for f_ in self.industry_files():
            if f_ is not None:
                _retry_copy(f_, bdir / f_.name)
        return str(bdir)

    def do_restore(self):
        bdir = self.backup_dir
        if not bdir:
            sys.exit("No usable backup folder. Set backup_dir in config.json or use --backup-dir.")
        files = sorted(bdir.glob("prices_*.sqlite.gz"))
        if self.db_path.exists():
            sys.exit("%s already exists. Rename or move it first, then run --restore again." % self.db_path)
        if not files:
            sys.exit("No prices_*.sqlite.gz backup found in %s" % bdir)
        self.data_dir.mkdir(exist_ok=True)
        with gzip.open(files[-1], "rb") as g, open(self.db_path, "wb") as f:
            shutil.copyfileobj(g, f, 1 << 20)
        for name, dest in (
            ("flags_latest.json", self.flags_path),
            ("watchlists_latest.json", self.watch_path),
            ("alerts_latest.json", self.alerts_path),
            ("alert_log_latest.json", self.alertlog_path),
            ("pivots_latest.json", self.pivots_path),
            ("avwaps_latest.json", self.avwaps_path),
            ("symbol_overrides.csv", self.overrides_path),
            ("price_adjustments.csv", self.adj_path),
        ):
            if (bdir / name).exists() and not dest.exists():
                shutil.copy2(bdir / name, dest)
        print("Restored %s into %s" % (files[-1].name, self.data_dir))

    def audit_symbol(self, arg: str) -> dict:
        import yfinance as yf
        tv = arg.strip().upper()
        if ":" not in tv:
            tv = "%s:%s" % (self.default_exch, tv)
        con = self.open_db()
        try:
            row = con.execute("SELECT yf FROM symbols WHERE tv=?", (tv,)).fetchone()
        finally:
            con.close()
        tickers = [row[0]] if row and row[0] else candidates(tv, self.read_overrides())
        h, used = None, None
        for t in tickers:
            try:
                x = yf.Ticker(t).history(period="max", auto_adjust=False, actions=True)
                if x is not None and len(x) > 30:
                    h, used = x, t
                    break
            except Exception:
                continue
        if h is None:
            return {"error": "No Yahoo data found for %s" % tv}
        if getattr(h.index, "tz", None) is not None:
            h.index = h.index.tz_localize(None)
        today = date.today()
        adj, auto = self.read_adjustments(), self.auto_adjust_on()
        raw = normalize_yahoo(h)
        raw = raw[~((raw["v"] == 0) & (raw["o"] == raw["h"]) & (raw["h"] == raw["l"]) & (raw["l"] == raw["c"]))]
        ratio = h["Adj Close"] / h["Close"]
        hd = h.copy()
        for col in ("Open", "High", "Low", "Close"):
            hd[col] = h[col] * ratio
        divadj = normalize_yahoo(hd)
        now_df, found = prepare_prices(raw.copy(), tv, adj, auto)
        variants = [("as Chartview now", now_df)]
        if found and not auto:
            variants.append(("one-day cliffs adjusted", prepare_prices(raw.copy(), tv, adj, True)[0]))
        variants.append(("dividends adjusted (Yahoo Adj Close)", prepare_prices(divadj.copy(), tv, adj, False)[0]))

        rows = []
        for name, d in variants:
            sp = {tf: round(float(rsi_spread(resample_ohlcv(d, tf, today)[0]["c"].to_numpy(float))[-1]), 2) for tf in ("D", "W", "M")}
            rows.append({"variant": name, "D": sp["D"], "W": sp["W"], "M": sp["M"]})

        return {
            "tv": tv,
            "yf": used,
            "bars": len(raw),
            "last_date": str(raw.index[-1].date()),
            "rows": rows,
            "cliffs": [{"date": str(d_), "pct": pct_, "fac": fac_} for d_, pct_, fac_ in found],
        }


# ----------------------------------------------------------------------------
# Local HTTP Server (Gzip JSON + Versioned Saves + Zero-Download Page Flips)
# ----------------------------------------------------------------------------
ENGINE: ChartviewEngine = None


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _query(self):
        parsed = urlparse(self.path)
        qs = {k: v[0] for k, v in parse_qs(parsed.query).items()}
        return parsed.path, qs

    def _send_bytes(self, code: int, body: bytes, ctype: str, ver: str = None, cache: str = "no-store"):
        use_gz = "gzip" in self.headers.get("Accept-Encoding", "") and len(body) > 1024
        if use_gz:
            body = gzip.compress(body, compresslevel=4)
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        if use_gz:
            self.send_header("Content-Encoding", "gzip")
        if ver:
            self.send_header("X-Chartview-Version", ver)
        self.end_headers()
        self.wfile.write(body)

    def _send_json(self, code: int, obj, ver: str = None):
        self._send_bytes(code, json.dumps(obj, separators=(",", ":")).encode("utf-8"), "application/json; charset=utf-8", ver=ver)

    def _read_json(self, max_bytes: int = 20_000_000):
        n = int(self.headers.get("Content-Length", 0))
        if n > max_bytes:
            raise ValueError("Payload too large")
        return json.loads(self.rfile.read(n).decode("utf-8")) if n else {}

    def _check_origin(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        port = self.server.server_port
        return origin in ("http://127.0.0.1:%d" % port, "http://localhost:%d" % port)

    def do_GET(self):
        path, qs = self._query()
        if path in ("/", "/index.html"):
            return self._send_bytes(200, (STATIC_DIR / "index.html").read_bytes(), "text/html; charset=utf-8")

        if path.startswith("/static/"):
            rel = path[len("/static/"):]
            fp = (STATIC_DIR / rel).resolve()
            if not str(fp).startswith(str(STATIC_DIR.resolve())) or not fp.exists():
                return self._send_bytes(404, b"Not found", "text/plain")
            ctype = {".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8"}.get(fp.suffix.lower(), "application/octet-stream")
            return self._send_bytes(200, fp.read_bytes(), ctype, cache="no-cache")

        if path == "/lib/lw.js":
            if LW_LOCAL_PATH and LW_LOCAL_PATH.exists():
                return self._send_bytes(200, LW_LOCAL_PATH.read_bytes(), "application/javascript; charset=utf-8", cache="public, max-age=86400")
            return self._send_bytes(404, b"Local lightweight-charts not found", "text/plain")

        eng = ENGINE
        if path == "/api/bootstrap":
            with eng.save_lock:
                flags = eng.read_flags()
                wls = eng.read_watchlists()["lists"]
                al = eng.alerts_payload()
                pivs = eng.read_pivots()["pivots"]
                avs = eng.read_avwaps()["avwaps"]
                vers = {k: eng.api_version(k) for k in ("flags", "watchlists", "alerts", "pivots", "avwaps")}
            ni = sum(1 for v in eng.idx_data.values() if v.get("g") != "ind")
            nd = sum(1 for v in eng.idx_data.values() if v.get("g") == "ind")
            return self._send_json(200, {
                "meta": {
                    "market": eng.market,
                    "candles": CANDLES_TF,
                    "adr_len": ADR_LEN,
                    "asof": eng.market_asof,
                    "source": eng.export_source,
                    "export_count": len(eng.export_symbols),
                    "shown": len(eng.summaries),
                    "backup_configured": bool(eng.backup_dir),
                    "lists_dir": str(eng.lists_dir),
                    "idx_count": ni,
                    "ind_count": nd,
                },
                "input_files": eng.list_input_files(),
                "flags": flags,
                "watchlists": wls,
                "alerts": al["alerts"],
                "events": al["events"],
                "astate": al["state"],
                "pivots": pivs,
                "avwaps": avs,
                "versions": vers,
                "issues": eng.issues,
                "sync": eng.sync_state,
            })

        if path == "/api/sync/status":
            return self._send_json(200, {
                "sync": eng.sync_state,
                "asof": eng.market_asof,
                "shown": len(eng.summaries),
                "issues": eng.issues,
                "alerts": eng.alerts_payload(),
                "idx_count": sum(1 for v in eng.idx_data.values() if v.get("g") != "ind"),
                "ind_count": sum(1 for v in eng.idx_data.values() if v.get("g") == "ind"),
            })

        if path == "/api/avwap":
            res = eng.query_avwap(qs.get("tv", ""), qs.get("tf", "D"), qs.get("d", ""), qs.get("how", "day"))
            return self._send_json(200 if res else 404, res or {"error": "no data"})

        if path == "/api/audit":
            tv = qs.get("tv", "")
            return self._send_json(200 if tv else 400, eng.audit_symbol(tv) if tv else {"error": "missing tv"})

        reads = {
            "/api/flags": ("flags", eng.read_flags),
            "/api/watchlists": ("watchlists", eng.read_watchlists),
            "/api/alerts": ("alerts", eng.alerts_payload),
            "/api/pivots": ("pivots", eng.read_pivots),
            "/api/avwaps": ("avwaps", eng.read_avwaps),
        }
        if path in reads:
            name, fn = reads[path]
            with eng.save_lock:
                data, ver = fn(), eng.api_version(name)
            return self._send_json(200, data, ver=ver)

        return self._send_bytes(404, b"Not found", "text/plain")

    def do_POST(self):
        if not self._check_origin():
            return self._send_json(403, {"error": "Forbidden origin"})
        path, _ = self._query()
        eng = ENGINE
        try:
            body = self._read_json()
        except Exception as e:
            return self._send_json(400, {"error": str(e)})

        if path == "/api/query":
            res = eng.query_view(
                view=body.get("view", "list"),
                wl=body.get("wl", ""),
                fc=body.get("fc", "all"),
                alv=body.get("alv", "new"),
                mem=body.get("mem", ""),
                flt=body.get("flt") or {},
                sort_spec=body.get("sort", ""),
            )
            per_page = int(body.get("per_page", 4))
            page = max(0, int(body.get("page", 0)))
            focus_tv = body.get("focus")
            page_syms = [focus_tv] if focus_tv else res["symbols"][page * per_page:(page + 1) * per_page]

            if body.get("include_charts", True) and page_syms:
                con = eng.open_db()
                charts = {}
                try:
                    for tv in page_syms:
                        c = eng.get_chart_local(tv, con=con)
                        if c:
                            charts[tv] = c
                finally:
                    con.close()
                res["charts"] = charts
                res["asof"] = eng.market_asof
            return self._send_json(200, res)

        if path == "/api/page":
            syms = body.get("symbols", [])[:18]
            con = eng.open_db()
            charts = {}
            try:
                for tv in syms:
                    c = eng.get_chart_local(tv, con=con)
                    if c:
                        charts[tv] = c
            finally:
                con.close()
            return self._send_json(200, {"charts": charts, "asof": eng.market_asof})

        if path == "/api/sync":
            started = eng.start_ui_sync(full=bool(body.get("full", False)), backup=bool(body.get("backup", True)))
            return self._send_json(200, {"started": started, "sync": eng.sync_state})

        if path == "/api/upload":
            try:
                if "content_b64" in body and "filename" in body:
                    raw = base64.b64decode(body["content_b64"])
                    fname = body["filename"]
                    syms = parse_symbols_from_bytes(fname, raw, default_exch=eng.default_exch)
                    if not syms:
                        return self._send_json(400, {"error": "No valid stock symbols found in file."})
                    safe = re.sub(r"[^A-Za-z0-9._\- ]", "_", fname)
                    (eng.input_dir / safe).write_bytes(raw)
                    eng.export_symbols, eng.export_source = syms, fname
                else:
                    return self._send_json(400, {"error": "Missing file payload."})

                # Check which symbols are missing from SQLite and download them cleanly upfront via Sync
                con = eng.open_db()
                try:
                    have = {r[0] for r in con.execute("SELECT DISTINCT sym FROM daily")}
                finally:
                    con.close()
                missing = [s for s in syms if s not in have]
                if missing:
                    eng.start_ui_sync(new_export_only=missing)
                else:
                    eng._refresh_metrics(syms, console=False)
                return self._send_json(200, {
                    "source": eng.export_source,
                    "count": len(syms),
                    "missing": len(missing),
                    "input_files": eng.list_input_files(),
                })
            except Exception as e:
                return self._send_json(400, {"error": str(e)})

        if path == "/api/select_input":
            fname = body.get("name", "")
            fp = (eng.input_dir / fname).resolve()
            if not str(fp).startswith(str(eng.input_dir.resolve())) or not fp.exists():
                return self._send_json(404, {"error": "File not found."})
            syms = read_symbols(fp, default_exch=eng.default_exch)
            eng.export_symbols, eng.export_source = syms, fp.name
            con = eng.open_db()
            try:
                have = {r[0] for r in con.execute("SELECT DISTINCT sym FROM daily")}
            finally:
                con.close()
            missing = [s for s in syms if s not in have]
            if missing:
                eng.start_ui_sync(new_export_only=missing)
            else:
                eng._refresh_metrics(syms, console=False)
            return self._send_json(200, {"source": fp.name, "count": len(syms), "missing": len(missing)})

        if path == "/api/backup":
            try:
                bdir = eng.do_backup()
                return self._send_json(200, {"ok": True, "path": bdir})
            except Exception as e:
                return self._send_json(400, {"error": str(e)})

        if path == "/api/adjust":
            try:
                eng.append_adjustment(body["tv"], body["ex"], float(body["fac"]))
                with eng.lock:
                    eng.issues = [i for i in eng.issues if not (i.get("tv_sym") == body["tv"] and i.get("ex") == body["ex"])]
                eng._refresh_metrics([body["tv"]], console=False)
                return self._send_json(200, {"ok": True, "issues": eng.issues})
            except Exception as e:
                return self._send_json(400, {"error": str(e)})

        if path == "/api/alertlog":
            eng.update_alertlog(body)
            return self._send_json(200, {"ok": True})

        if path in ("/api/flags", "/api/watchlists", "/api/alerts", "/api/pivots", "/api/avwaps"):
            name = path[5:]
            with eng.save_lock:
                req_ver = self.headers.get("X-Chartview-Version")
                if req_ver and req_ver != eng.api_version(name):
                    return self._send_json(409, {"error": "stale"})
                if name == "flags":
                    eng.write_flags(body)
                elif name == "watchlists":
                    eng.write_watchlists(body)
                    threading.Thread(target=eng.rebuild_indices, daemon=True).start()
                elif name == "alerts":
                    eng.write_alerts(body)
                elif name == "pivots":
                    eng.write_pivots(body)
                elif name == "avwaps":
                    eng.write_avwaps(body)
                    eng.invalidate_all_charts()
                ver = eng.api_bump(name)
            return self._send_json(200, {"ok": True}, ver=ver)

        return self._send_json(404, {"error": "Unknown endpoint"})

    def log_message(self, *args):
        pass


def serve(port: int, open_browser: bool, eng: ChartviewEngine):
    url = "http://127.0.0.1:%d/" % port
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    except OSError:
        print("\n" + "!" * 70)
        print("PORT %d IS BUSY. Another Chartview window is still running." % port)
        print("Close the other black window (or press Ctrl+C in it), then run again.")
        print("!" * 70)
        return
    print("\nChartview v12 is running at %s" % url)
    print("Keep this window open while you work. Close it to stop. To open fast later: %s" % eng.bat("open"))
    if open_browser:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


def main():
    global ENGINE
    ap = argparse.ArgumentParser(description="Local Chartview v12 for TradingView screener exports")
    ap.add_argument("--input", help="input file (default: newest file in input/)")
    ap.add_argument("--no-fetch", action="store_true", help="skip download and backup, open fast from cache")
    ap.add_argument("--full", action="store_true", help="download full 30-year history again for every symbol")
    ap.add_argument("--no-open", action="store_true", help="do not open the browser")
    ap.add_argument("--workers", type=int, default=WORKERS)
    ap.add_argument("--no-serve", action="store_true", help="prepare and back up only, do not start the server")
    ap.add_argument("--port", type=int, default=PORT)
    ap.add_argument("--backup", action="store_true", help="back up data now and exit")
    ap.add_argument("--restore", action="store_true", help="restore newest backup into data/ and exit")
    ap.add_argument("--backup-dir", help="backup folder (default: backup_dir in config.json)")
    ap.add_argument("--market", default="", help="separate market data set, e.g. us (data_us, input_us)")
    ap.add_argument("--audit", metavar="SYMBOL", help="compare RSI spread of one stock raw vs adjusted")
    a = ap.parse_args()

    eng = ChartviewEngine(market=a.market, backup_dir_cli=a.backup_dir, workers=a.workers)
    ENGINE = eng

    if eng.market:
        print("Market: %s  (data folder: %s)" % (eng.market, eng.data_dir.name))

    if a.backup:
        bdir = eng.do_backup()
        print("Backup saved in %s" % bdir)
        return
    if a.restore:
        eng.do_restore()
        return
    if a.audit:
        res = eng.audit_symbol(a.audit)
        if "error" in res:
            print(res["error"])
            return
        print("\nAudit %s  (Yahoo %s, %d bars, last %s)" % (res["tv"], res["yf"], res["bars"], res["last_date"]))
        print("RSI spread of LAST bar              %8s %8s %8s" % ("D", "W", "M"))
        for r in res["rows"]:
            print("  %-34s %8.2f %8.2f %8.2f" % (r["variant"], r["D"], r["W"], r["M"]))
        for c in res["cliffs"]:
            print("  cliff %s (%+.1f%%): %s,%s,%.3f" % (c["date"], c["pct"], res["tv"], c["date"], c["fac"]))
        return

    path = Path(a.input) if a.input else eng.newest_input()
    symbols = read_symbols(path, default_exch=eng.default_exch)
    if not symbols:
        sys.exit("No symbols found in %s" % path)
    eng.export_symbols = symbols
    eng.export_source = path.name
    print("Input: %s  (%d symbols)" % (path.name, len(symbols)))

    if not a.no_fetch:
        try:
            import yfinance  # noqa: F401
        except ImportError:
            sys.exit("yfinance is missing. Run:  pip install -r requirements.txt")

    eng.prepare_workspace(
        fetch=not a.no_fetch,
        full=a.full,
        console=True,
        run_backup=not a.no_fetch,
        background_backup=not a.no_serve,
    )

    if a.no_serve:
        print("Server not started (--no-serve).")
    else:
        serve(a.port, not a.no_open, eng)


if __name__ == "__main__":
    main()
