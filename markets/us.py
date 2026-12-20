"""US common-stock universe. Cache the last complete screen separately from private lists."""
from collections import Counter, defaultdict
from datetime import datetime, timezone
import csv
import json
import math
from pathlib import Path
import re
from statistics import median

import requests


COLUMNS = ["name", "description", "type", "typespecs", "exchange", "market_cap_basic",
           "close", "currency", "sector", "industry", "Perf.1M", "average_volume_30d_calc",
           "time", "Volatility.M"]
EXCHANGES = ("NASDAQ", "NYSE")
MIN_CAP = 500_000_000
LOW_CAP = 1_000_000_000
MAJOR_TURNOVER = 25_000_000
MIN_PRICE = 10
SOURCE = "https://scanner.tradingview.com/america/scan"


def parse_screen(payload):
    rows = payload["data"]
    if len(rows) != payload["totalCount"] or not rows:
        raise ValueError("Incomplete US screener response")
    # Use the predominant trading session. Do not mix sparse early updates with yesterday.
    stamp, count = Counter(row["d"][12] for row in rows).most_common(1)[0]
    if not stamp or count < .9 * len(rows):
        raise ValueError("US session is still updating")
    stocks = {}
    for row in rows:
        symbol, _, kind, specs, exchange, cap, close, currency, sector, industry, perf, vol, when, swing = row["d"]
        tv = row["s"]
        if (when != stamp or exchange not in EXCHANGES or currency != "USD"
                or kind != "stock" or specs != ["common"] or tv != f"{exchange}:{symbol}"
                or not re.fullmatch(r"[A-Z0-9.]+", symbol) or not sector or not industry
                or not cap or not close or not math.isfinite(cap) or not math.isfinite(close)
                or cap < MIN_CAP or close <= MIN_PRICE):
            continue
        stocks[tv] = dict(cap=cap, close=close, sector=sector, industry=industry,
                          perf=perf, turnover=close * (vol or 0), swing=swing)
    return dict(day=datetime.fromtimestamp(stamp, timezone.utc).date().isoformat(), stocks=stocks)


def screen(path: Path, fetch):
    previous = json.loads(path.read_text(encoding="utf8")) if path.exists() else None
    if not fetch:
        if previous is None:
            raise ValueError("Run US Sync EOD first to build the screened universe")
        return previous
    rules = [("exchange", "in_range", EXCHANGES), ("type", "equal", "stock"),
             ("market_cap_basic", "egreater", MIN_CAP), ("close", "greater", MIN_PRICE)]
    response = requests.post(SOURCE, timeout=(6, 30), json={
        "filter": [dict(left=k, operation=op, right=value) for k, op, value in rules],
        "columns": COLUMNS, "sort": dict(sortBy="market_cap_basic", sortOrder="desc"),
        "range": [0, 8000]})
    response.raise_for_status()
    fresh = parse_screen(response.json())
    stocks = fresh["stocks"]
    if (min(sum(s.startswith(ex + ":") for s in stocks) for ex in EXCHANGES) < 300
            or len({r["sector"] for r in stocks.values()}) < 15
            or previous and (fresh["day"] < previous["day"] or len(stocks) < .75 * len(previous["stocks"]))):
        raise ValueError("Incomplete or outdated US listings. Previous screen preserved.")
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(fresh, separators=(",", ":"), allow_nan=False), encoding="utf8")
    tmp.replace(path)
    return fresh


def major(row):
    return row["cap"] >= LOW_CAP and row["turnover"] >= MAJOR_TURNOVER


def focus(stocks, key, limit):
    """Rank activity across liquid members. Retain all eligible names in selected groups."""
    groups = defaultdict(list)
    for tv, row in stocks.items():
        groups[row[key]].append(tv)
    ranked = []
    for name, members in groups.items():
        liquid = [stocks[t] for t in members if stocks[t]["turnover"] >= 10_000_000
                  and stocks[t]["perf"] is not None and stocks[t]["swing"] is not None]
        if len(liquid) < 5:
            continue
        # One extra point per 10x in turnover, so the biggest sectors do not dominate.
        score = (median(abs(r["perf"]) for r in liquid) + median(r["swing"] for r in liquid)
                 + math.log10(sum(r["turnover"] for r in liquid) / 1e8))
        ranked.append((-score, name))
    return [dict(name=name, symbols=groups[name]) for _, name in sorted(ranked)[:limit]]


def resolve_symbols(symbols, available):
    by_code = {t.split(":")[1].replace(".", "-"): t for t in available}
    accepted, skipped = {}, []
    for tv in symbols:
        ex, name = tv.split(":", 1)
        match = by_code.get(name.replace(".", "-"))
        if match and (ex == "AUTO" or match.startswith(ex + ":")):
            accepted[match] = None
        else:
            skipped.append(tv.removeprefix("AUTO:"))
    return list(accepted), skipped


def themes(stocks):
    with Path(__file__).with_name("themes.csv").open(encoding="utf8") as f:
        for row in csv.DictReader(f):
            members, _ = resolve_symbols(["AUTO:" + t for t in row["Tickers"].split()], stocks)
            if len(members) >= 3:
                yield dict(name=row["Theme"], symbols=members)


def roster(item, stocks):
    if item["file"] == "composite":
        return [t for t in stocks if t.startswith("NASDAQ:")]
    return resolve_symbols(["AUTO:" + s.split(":")[-1] for s in item["mem"]], stocks)[0]
