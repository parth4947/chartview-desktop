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
    # Older public installs may have downloaded prices before any memberships.
    if any(not item["mem"] for item in book["items"]):
        seed = json.loads(path.with_suffix("").read_text(encoding="utf8"))
        original = {i["link"]: i for i in seed["items"]}
        for item in book["items"]:
            if not item["mem"] and item["link"] in original:
                item["mem"] = original[item["link"]]["mem"]
        for key in ("sector", "industry"):
            book[key] = {**seed[key], **book[key]}
    return book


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
            have = {r[0] for r in anchor["bars"]}
            days = [d for d in sessions if d>=(anchor["bars"][0][0] if have else sessions[-252:][0]) and (d not in have or d>=sessions[-3:][0])]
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
        sectors.update(members)
    book["sector"]=sectors


US_URLS={
    "sp500":"https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv",
    "ndx":"https://api.nasdaq.com/api/quote/list-type/nasdaq100",
    "SP400":"https://en.wikipedia.org/wiki/List_of_S%26P_400_companies",
    "soxdata":"https://indexes.nasdaqomx.com/Index/WeightingData",
    "iwm.csv":"https://www.ishares.com/us/products/239710/ishares-russell-2000-etf/latest-holdings.csv",
    "smh.xlsx":"https://www.vaneck.com/us/en/etf/equity/smh/holdings/download/xlsx",
    "screener":"https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=10000&offset=0&download=true",
    "nas":"https://www.nasdaqtrader.com/dynamic/symdir/nasdaqlisted.txt",
    "nyse":"https://www.nasdaqtrader.com/dynamic/symdir/otherlisted.txt",
}
SPDR="https://www.ssga.com/us/en/individual/etfs/library-content/products/fund-data/etfs/us/holdings-daily-us-en-{}.xlsx"
ROUND="https://www.roundhillinvestments.com/assets/data/FilepointRoundhill.40RU.RU_Holdings_{}.csv"
GLOBAL="https://www.globalxetfs.com/funds/{}/"


def us_file(key):
    if key=="soxdata":
        for i in range(1,7):
            d=date.today()-timedelta(days=i)
            if d.weekday()>=5:
                continue
            r=requests.post(US_URLS[key],headers=HEADERS,timeout=10,
                            data={"id":"SOX","tradeDate":d.isoformat(),"timeOfDay":"EOD"})
            if r.ok and len(r.json().get("aaData",[]))==30:
                return r.content
        raise ValueError("No recent SOX constituent file")
    if key=="dram10":
        for i in range(1,8):
            d=date.today()-timedelta(days=i)
            if d.weekday()>=5:
                continue
            raw=get(ROUND.format(d.strftime("%m%d%Y")))
            if raw.startswith(b"Date,Account,"):
                return raw
        raise ValueError("No recent Roundhill file")
    if key in US_URLS:
        return get(US_URLS[key])
    if key.endswith(".xlsx") or key=="dow":
        return get(SPDR.format("dia" if key=="dow" else key[:3].lower()))
    return get(GLOBAL.format(key))


def us_components(book, fetch=us_file):
    from openpyxl import load_workbook
    def csvrows(key,sep=","):
        return list(csv.reader(io.StringIO(fetch(key).decode("utf-8-sig","replace")),delimiter=sep))
    listings={}
    for row in csvrows("nas","|")[1:]:
        if len(row)>6 and row[3]=="N" and row[6]=="N":
            listings[row[0]]="NASDAQ"
    for row in csvrows("nyse","|")[1:]:
        if len(row)>6 and row[4]=="N" and row[6]=="N":
            listings[row[0].replace(".","-")]={"N":"NYSE","A":"AMEX","P":"AMEX","Z":"CBOE"}.get(row[2],"NYSE")
    sector,industry={},{}
    screen=json.loads(fetch("screener"))["data"]["rows"]
    for r in screen:
        sym=r["symbol"].replace(".","-")
        if r["sector"] and r["sector"]!="N/A": sector[sym]=r["sector"].strip()
        if r["industry"] and r["industry"]!="N/A": industry[sym]=r["industry"].strip()
    if len(sector)<2500 or len(listings)<3000:
        raise ValueError("US listings file incomplete")
    def holdings(key):
        if key=="sp500":return [r[0] for r in csvrows(key)[1:] if r]
        if key=="ndx":return [r["symbol"] for r in json.loads(fetch(key))["data"]["data"]["rows"]]
        if key=="soxdata":return [r["Symbol"] for r in json.loads(fetch(key))["aaData"]]
        if key=="SP400":
            from bs4 import BeautifulSoup
            table=BeautifulSoup(fetch(key),"html.parser").select_one("table.wikitable")
            return [t.get_text(strip=True) for t in table.select("tr td:first-child")]
        if key=="iwm.csv":return [r[0] for r in csvrows(key) if len(r)>4 and r[3]=="Equity"]
        if key=="composite":
            return [k for k in listings if listings[k]=="NASDAQ" and k in sector and not k.endswith(("+","="))]
        if key.endswith(".xlsx") or key=="dow":
            wb=load_workbook(io.BytesIO(fetch(key)),read_only=True)
            data=list(wb.active.values)
            wb.close()
            return [r[1] for r in data if len(r)>3 and r[1] and isinstance(r[0],int) and r[5]=="Stock"] if key=="smh.xlsx" else [
                r[1] for r in data[5:] if r[1] and re.fullmatch("[A-Z.\\-]{1,8}",str(r[1])) and r[1] not in ("USD","CASH")]
        if key=="dram10":
            return [r[2] for r in csvrows(key) if len(r)>4 and r[1]=="DRAM" and
                    (" " in r[2] or r[2] in listings) and "TRS" not in r[2] and r[2]!="FGXXX"]
        html=fetch(key).decode("utf8","replace").replace('\\"','"')
        return re.findall(r'"netAssets":"[^"]+","ticker":"([^"]+)"',html)
    def read(item):
        try:
            syms=list(dict.fromkeys(str(s).strip().replace(".","-") for s in holdings(item["file"]) if s))
            syms=[s for s in syms if s not in ("-","--","USD","Cash","CASH") and "CASH" not in s]
            if len(syms)<max(4,len(item["mem"])*.72):
                raise ValueError("Short member file")
            item["mem"]=[listings.get(s,"OTHER")+":"+s for s in syms]
            item["checked"]=date.today().isoformat()
        except Exception as exc:
            if not item["mem"]:raise
            return item["name"]+" / "+type(exc).__name__
    with ThreadPoolExecutor(3) as pool:
        problems=[msg for msg in pool.map(read,book["items"]) if msg]
    book.update(sector=sector,industry=industry)
    return problems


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



