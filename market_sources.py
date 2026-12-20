"""Daily official index reports, US OHLC and public constituent files."""
import csv
import gzip
import io
import json
import math
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote
import requests

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36"}
ROOT = Path(__file__).resolve().parent / "markets"
INDIA_FILES = "https://www.niftyindices.com/IndexConstituent/"
DAILY = "https://nsearchives.nseindia.com/content/indices/ind_close_all_{}.csv"
YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/{}?range={}&interval=1d"


def read_book(us):
    path = ROOT / ("us.json.gz" if us else "india.json.gz")
    if not path.exists():
        return json.loads(path.with_suffix("").read_text(encoding="utf8"))
    with gzip.open(ROOT / ("us.json.gz" if us else "india.json.gz"), "rt", encoding="utf8") as f:
        book = json.load(f)
    if us:
        # Only reuse histories and rosters for the current reference list.
        refs = json.loads(path.with_suffix("").read_text(encoding="utf8"))
        cached = {item["ticker"]: item for item in book["items"]}
        for item in refs["items"]:
            old = cached.get(item["ticker"], {})
            item["bars"] = old.get("bars", [])
            item["mem"] = old.get("mem", [])
            item["checked"] = old.get("checked", book.get("member_date", ""))
        refs["member_date"] = book.get("member_date", "")
        return refs
    # The bundled catalogue defines the tabs. Reuse prices and any newer
    # memberships without hiding indices added since the first installation.
    seed = json.loads(path.with_suffix("").read_text(encoding="utf8"))
    cached = {item["link"]: item for item in book["items"]}
    for item in seed["items"]:
        old = cached.get(item["link"])
        if not old:
            continue
        item["bars"] = old["bars"]
        checked = old.get("checked", book.get("member_date", ""))
        if old["mem"] and checked >= item.get("checked", seed["member_date"]):
            item.update(mem=old["mem"], checked=checked)
    seed["sector"].update(book.get("sector", {}))
    seed["member_date"] = max(seed["member_date"], book.get("member_date", ""))
    return seed


def store(book):
    path = ROOT / (book["market"] + ".json.gz")
    tmp = path.with_suffix(".tmp-" + str(os.getpid()))
    with gzip.open(tmp, "wt", compresslevel=5, encoding="utf8") as f:
        json.dump(book, f, separators=(",", ":"), allow_nan=False)
    os.replace(tmp, path)


def get(url):
    r = requests.get(url, headers=HEADERS, timeout=(5, 15))
    r.raise_for_status()
    return r.content


def candle(d, vals):
    try:
        o, h, l, c = (float(x) for x in vals[:4])
        v = float(vals[4]) if vals[4] not in (None, "", "-") else 0.0
        if not (0 < l <= min(o,c) <= max(o,c) <= h and math.isfinite(h) and math.isfinite(v)):
            return None
        return [d, round(o,5), round(h,5), round(l,5), round(c,5), int(v)]
    except (ValueError, TypeError, IndexError):
        return None


def nse_rows(raw, day):
    reader = csv.reader(io.StringIO(raw.decode("utf-8-sig", "replace")))
    stamp = date.fromisoformat(day).strftime("%d-%m-%Y")
    result = {}
    for row in reader:
        if len(row)<9 or row[1].strip()!=stamp:
            continue
        point = candle(day, row[2:6]+[row[8]])
        if point:
            result[row[0].strip().lower().replace("nifty free float ","nifty ")] = point
    return result


def us_rows(raw, ticker, until):
    data = json.loads(raw)["chart"]["result"][0]
    if data["meta"]["symbol"].upper() != ticker.upper():
        raise ValueError("Unexpected symbol")
    q = data["indicators"]["quote"][0]
    result = {}
    for i, t in enumerate(data["timestamp"]):
        day = datetime.fromtimestamp(t,timezone.utc).date().isoformat()
        if day<=until:
            bar = candle(day,[q[k][i] for k in ("open","high","low","close","volume")])
            if bar:
                result[day]=bar
    return list(result.values())


def merge(item, bars):
    table = {b[0]: b for b in item["bars"]}
    table.update((b[0],b) for b in bars)
    item["bars"] = [table[d] for d in sorted(table)]


def refresh_prices(book, sessions):
    """Refresh stored series only on explicit data sync, never while paging."""
    problems = []
    items = book["items"]
    if not sessions:
        return ["No local trading sessions"]
    def refresh(item):
        try:
            if book["market"]=="us":
                sym=item["ticker"]
                span = "10y" if not item["bars"] or (date.fromisoformat(sessions[-1])-date.fromisoformat(item["bars"][-1][0])).days>65 else "3mo"
                bars = us_rows(get(YAHOO.format(quote(sym),span)),sym,sessions[-1])
                if not bars:
                    raise ValueError("No bars")
                old={b[0]:b[4] for b in item["bars"]}
                # A split rescales the overlap. Never splice it into an unscaled history.
                revised=any(abs(b[4]/old[b[0]]-1)>.10 for b in bars if b[0] in old)
                if revised:
                    full=us_rows(get(YAHOO.format(quote(sym),"10y")),sym,sessions[-1]) if span!="10y" else bars
                    if len(full)<len(old)*.9 or full[-1][0]<max(old):
                        raise ValueError("Incomplete split refresh")
                    item["bars"]=full
                else:
                    merge(item,bars)
            else:
                stamp = date.fromisoformat(item).strftime("%d%m%Y")
                data = nse_rows(get(DAILY.format(stamp)),item)
                if "nifty 50" not in data:
                    raise ValueError("Missing snapshot")
                return data
        except (requests.RequestException,ValueError,KeyError,TypeError,IndexError) as err:
            problems.append(str(item if isinstance(item,str) else item["name"])+" / "+type(err).__name__)
        return {}
    with ThreadPoolExecutor(3) as pool:
        if book["market"]=="us":
            list(pool.map(refresh,items))
        else:
            anchor = next(i for i in items if i["ticker"]=="NIFTY")
            recent = sessions[-253:]
            first = anchor["bars"][0][0] if anchor["bars"] else recent[0]
            # Backfill new indices on upgrade. Do not request pre-launch dates
            # again once the first official close has been found.
            needed = set(sessions[-3:])
            for item in items:
                bars = item["bars"]
                start = max(first, bars[0][0]) if bars else recent[0]
                have = {r[0] for r in bars}
                needed.update(d for d in sessions if d >= start and d not in have)
            days = sorted(needed)
            reports = list(pool.map(refresh,days))
            for g in items:
                key=g["name"].lower()
                merge(g,[r[key] for r in reports if key in r])
    store(book)
    return problems


def members_nse(raw):
    rows=csv.DictReader(io.StringIO(raw.decode("utf-8-sig","replace")))
    return {"NSE:"+r["Symbol"].strip().replace("&","_").replace("-","_"):r["Industry"].strip()
            for r in rows if r.get("Symbol","").strip() and r.get("Industry")}


def refresh_india_members(book, fetch=get):
    with ThreadPoolExecutor(3) as pool:
        def load(item):
            members=members_nse(fetch(INDIA_FILES+item["file"]))
            if len(members)<max(3,len(item["mem"])*0.65):
                raise ValueError("Incomplete constituent file for "+item["name"])
            return members
        groups=list(pool.map(load,book["items"]))
    sectors=members_nse(fetch(INDIA_FILES+"ind_nifty1000_list.csv"))
    if len(sectors)<900:
        raise ValueError("Incomplete Nifty 1000 classification")
    for item,members in zip(book["items"],groups):
        item["mem"]=list(members)
        item["checked"]=date.today().isoformat()
        sectors.update(members)
    book["sector"]=sectors


US_URLS={
    "sp500":"https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv",
    "ndx":"https://api.nasdaq.com/api/quote/list-type/nasdaq100",
    "SP400":"https://en.wikipedia.org/wiki/List_of_S%26P_400_companies",
    "iwm.csv":"https://www.ishares.com/us/products/239710/ishares-russell-2000-etf/latest-holdings.csv",
    "dow": "https://www.ssga.com/us/en/individual/etfs/library-content/products/fund-data/etfs/us/holdings-daily-us-en-dia.xlsx",
}


def us_file(key):
    return get(US_URLS[key])


def us_components(book, fetch=us_file):
    """Reference rosters only. The US screen supplies the exchange and eligibility."""
    def holdings(key):
        raw = fetch(key)
        if key == "dow":
            from openpyxl import load_workbook
            wb = load_workbook(io.BytesIO(raw), read_only=True)
            try:
                return [row[1] for row in list(wb.active.values)[5:] if len(row)>1 and row[1]]
            finally:
                wb.close()
        if key == "ndx":
            return [r["symbol"] for r in json.loads(raw)["data"]["data"]["rows"]]
        if key == "SP400":
            from bs4 import BeautifulSoup
            table = BeautifulSoup(raw, "html.parser").select_one("table.wikitable")
            return [t.get_text(strip=True) for t in table.select("tr td:first-child")]
        text = raw.decode("utf-8-sig", "replace")
        if key == "sp500":
            return [r[0] for r in list(csv.reader(io.StringIO(text)))[1:] if r]
        if key == "iwm.csv":
            return [r[0] for r in csv.reader(io.StringIO(text)) if len(r)>4 and r[3]=="Equity"]
        raise ValueError("Unknown reference file")

    def read(item):
        key = item["file"]
        if key == "composite":
            item["mem"] = []  # Derived from the screened Nasdaq listings each session.
            return
        try:
            symbols = dict.fromkeys(str(s).strip().replace(".", "-") for s in holdings(key))
            members = ["US:" + s for s in symbols if re.fullmatch("[A-Z0-9-]{1,10}", s) and s not in ("USD", "CASH", "-")]
            floor = {"dow": 30, "sp500": 490, "ndx": 95, "SP400": 390, "iwm.csv": 1500}.get(key, 10)
            if len(members) < max(floor, len(item["mem"]) * .7):
                raise ValueError("Incomplete holdings")
            item.update(mem=members, checked=date.today().isoformat())
        except Exception as exc:
            return item["name"] + " / " + type(exc).__name__

    with ThreadPoolExecutor(3) as pool:
        return [msg for msg in pool.map(read, book["items"]) if msg]


if __name__=="__main__":
    import sys
    us="--us" in sys.argv
    book=read_book(us)
    if us:
        for problem in us_components(book):
            print("Keeping previous members:",problem)
    else:
        refresh_india_members(book)
    book["member_date"]=date.today().isoformat()
    store(book)
    print("Constituent refresh complete. Reopen Chartview.")



