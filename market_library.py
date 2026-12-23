"""Keep exchange price series independent of the user's equal-weight groups."""
from collections import Counter, defaultdict
from contextlib import closing
from datetime import date
from statistics import median
import numpy as np
import pandas as pd
import hashlib
import sqlite3
import json

from indicators import (ADR_LEN, daily_adr, avwap_anchor, avwap_daily, compute_symbol, ema_array,
                        period_rows, resample_ohlcv, spread_matches, spread_signals, weekly_swing_high)
from market_sources import read_book, refresh_prices
from markets import us as usa, us_groups


def member_ranks(stocks):
    """Median of full-market stock ranks for each horizon, excluding missing ranks."""
    result = {}
    for key in ("rs", "rs3m", "rs1m"):
        scores = [s[key] for s in stocks if s.get(key) is not None]
        result[key] = round(median(scores)) if scores else None
    return result


def in_set(meta, group):
    kind = meta["g"]
    if group == "all":
        return kind in ("idx", "ind")
    if group == "major":
        return meta.get("major", False)
    if group in ("Broad", "Sector", "Theme"):
        return meta.get("category")==group
    return kind == group


def code(tv):
    return tv.split(":",1)[-1].replace(".","-")


class MarketLibrary:
    def __init__(self, engine):
        self.engine=engine
        self.us=engine.market=="us"
        self.book=read_book(self.us)
        self.benchmark="IDX:REF_SPX" if self.us else "IDX:REF_NIFTY"
        self.raw_industry={}
        self.focus_names = {}
        self._spread_cache = {}

    def us_groups(self):
        eng = self.engine
        stocks = {tv: eng.us_stocks[tv] for tv in eng.export_symbols}
        sectors = us_groups.groups(stocks, "sector")
        industries = us_groups.groups(stocks, "industry")
        self.focus_names = {"sector": {g["name"] for g in sectors},
                            "industry": {g["name"] for g in industries}}
        return ([(g, g["name"], "IDX:SEC_", "ref") for g in sectors]
                + [(g, g["name"], "IDX:THEME_", "ref") for g in usa.themes(stocks)]
                + [(g, g["name"], "IDX:IND_", "ind") for g in industries])

    def starter_symbols(self):
        # Keep index order and count overlapping constituents only once.
        return list(dict.fromkeys(tv for item in self.book["items"]
                                  if item["ticker"] not in ("^IXIC", "^RUT")
                                  for tv in item["mem"]
                                  if tv.startswith(("NSE:", "NYSE:", "NASDAQ:", "AMEX:", "CBOE:"))))

    def cache(self):
        path=self.engine.prepared.path.with_name("groups_us.sqlite" if self.us else "groups.sqlite")
        path.parent.mkdir(parents=True,exist_ok=True)
        db=sqlite3.connect(path)
        db.execute("CREATE TABLE IF NOT EXISTS index_cache(idx_tv TEXT PRIMARY KEY, sig TEXT, meta_json TEXT, ohlcv_blob BLOB)")
        db.execute("CREATE TABLE IF NOT EXISTS metrics(tv TEXT PRIMARY KEY, sig TEXT, body TEXT)")
        return db

    def summary(self,db,tv,meta,today):
        # Include every price and date, including revisions to earlier sessions.
        frame=meta["df"]
        digest=hashlib.sha256(b"idx-v1")
        digest.update(frame.index.asi8.tobytes())
        digest.update(frame.to_numpy(dtype="float64").tobytes())
        digest.update(json.dumps([meta[k] for k in ("name","g","n","br")]).encode())
        sig=digest.hexdigest()
        row=db.execute("SELECT body FROM metrics WHERE tv=? AND sig=?",(tv,sig)).fetchone()
        if row:
            from indicators import is_bar_forming
            sm=json.loads(row[0])
            for tf in ("W","M","Q"):
                sm["tf"][tf]["f"]=int(is_bar_forming(sm["last_day"],tf,today))
            return sm
        _,sm=compute_symbol(frame,tv,"",today,idx_meta=meta,need_chart=False)
        db.execute("INSERT OR REPLACE INTO metrics VALUES (?,?,?)",(tv,sig,json.dumps(sm)))
        return sm

    def sync(self, con):
        sessions=[r[0] for r in con.execute(
            "SELECT d FROM daily WHERE d>=date((SELECT MAX(d) FROM daily),'-730 days') "
            "GROUP BY d HAVING COUNT(*)>=3 ORDER BY d")]
        return refresh_prices(self.book,sessions)

    def classifications(self, inds):
        eng=self.engine
        sectors=self.book["sector"]
        self.raw_industry={tv:i["name"] for i in inds for tv in i["symbols"]}
        self.sectors={}
        self.industries={}
        for tv in eng.summaries:
            if tv.startswith(("IDX:","BENCH:")):continue
            sector=sectors.get(code(tv) if self.us else tv)
            industry=self.raw_industry.get(tv) or self.book["industry"].get(code(tv))
            if sector:self.sectors[tv]=sector.replace("Oil Gas &","Oil, Gas &").replace("Media Entertainment","Media, Entertainment")
            if industry:self.industries[tv]=industry
        # Optional local estimates for stocks outside provider classifications.
        # Only use industries with at least three labels and a clear majority.
        votes=defaultdict(Counter)
        for tv,sector in self.sectors.items():
            if tv in self.industries:votes[self.industries[tv]][sector]+=1
        self.estimated={}
        for tv,industry in self.industries.items():
            if tv in self.sectors:continue
            counts=votes[industry]
            if sum(counts.values())<3:continue
            best,n=counts.most_common(1)[0]
            if n/sum(counts.values())>=0.6:self.estimated[tv]=best
        return inds

    def populate(self,out,db):
        eng=self.engine
        if self.us:
            for tv, group in out.items():
                if group["g"] == "ind":
                    group.update(kind="Equal weight", source="Chartview industry · TradingView screen",
                                 checked=eng.market_asof, covered=group["mem"])
                    continue
                if group["g"] != "ref":
                    continue
                theme = tv.startswith("IDX:THEME_")
                group.update(category="Theme" if theme else "Sector", kind="Equal weight",
                             major=not theme and group["name"] in us_groups.QUICK_SECTORS,
                             link="", covered=group["mem"], checked=eng.market_asof,
                             source="Chartview theme" if theme else "Chartview sector · TradingView screen")
        else:
            members = defaultdict(list)
            for tv, name in self.raw_industry.items():
                members[name].append(tv)
            for group in out.values():
                if group["g"] == "ind":
                    roster = members[group["name"]]
                    group.update(kind="Equal weight", source="Chartview industries · TradingView screen",
                                 checked=eng.india_screen["day"], covered=group["mem"],
                                 mem=roster, n=len(roster))
        for item in self.book["items"]:
            tv="IDX:REF_"+item["link"].split(":")[1]
            bars=item["bars"]
            if not bars:
                continue
            df=pd.DataFrame(bars,columns=["date","o","h","l","c","v"])
            df.index=pd.to_datetime(df.pop("date"))
            members=usa.roster(item, eng.export_symbols) if self.us else list(dict.fromkeys(item["mem"]))
            covered=[t for t in members if t in eng.summaries]
            stocks=[eng.summaries[t] for t in covered]
            meta={k:item[k] for k in ("category","major","name","kind","link","source")}
            if self.us:
                meta["source"] += " · screened members, original index prices"
            meta.update(g="ref",list="",df=df,n=len(members),mem=members,covered=covered,
                        checked=item.get("checked",self.book["member_date"]),
                        br=[sum(bool(s.get("breadth",{}).get("w10")) for s in stocks),len(covered)])
            out[tv]=meta
            sm=self.summary(db,tv,meta,date.today())
            sm.update(s=item["name"])
            eng.summaries[tv]=sm

    def memberships(self):
        """Compact reverse map refreshed after sync, independent of chart paging."""
        with self.engine.lock:
            stocks = {tv: [self.sectors.get(tv), self.industries.get(tv), []]
                      for tv in self.engine.summaries if not tv.startswith(("IDX:", "BENCH:"))}
            groups = []
            for tv, g in self.engine.idx_data.items():
                if g["g"] != "ref":
                    continue
                idx = len(groups)
                groups.append({key: g.get(key) for key in
                               ("name", "kind", "link", "category", "source", "major", "n")} | {"tv": tv})
                for member in g["mem"]:
                    if member in stocks:
                        stocks[member][2].append(idx)
            fixes = dict(self.engine.verified_prices)
            if self.engine.supplement:
                fixes.update(self.engine.supplement.verified_prices)
            return {"groups": groups, "stocks": stocks, "corrections": fixes}

    def performance(self,group):
        # Date keys align instruments on exact endpoints, never forward-fill a missing session.
        groups=self.engine.idx_data
        reference=groups[self.benchmark]
        dates=reference["df"].index.strftime("%Y-%m-%d").tolist()
        def pack(tv,g):
            frame=g["df"]
            data={k:g.get(k) for k in ("name","g","kind","category","link","source","checked","n","br","med_rs")}
            series=frame["c"].reindex(reference["df"].index)
            data.update(tv=tv,values=[None if pd.isna(x) else round(float(x),5) for x in series],
                        covered=len(g.get("covered",g["mem"])),last=frame.index[-1].date().isoformat())
            return data
        return {"dates":dates,"reference":pack(self.benchmark,reference),
                "groups":[pack(tv,g) for tv,g in groups.items() if in_set(g,group)]}

    def members(self,tv):
        g=self.engine.idx_data[tv]
        syms=g["mem"]
        return {"name":g["name"],"symbols":syms,"covered":[t for t in syms if t in self.engine.summaries],
                "source":g.get("source","Local equal-weight basket"),"checked":g.get("checked","")}

    def adr_members(self, symbols, end, bounds):
        """Match the chart's daily ADR at the selected session, before rounding returns."""
        eng = self.engine
        lo, hi = bounds
        matches = set()
        adj = eng.read_adjustments()
        for extra in (False, True):
            batch = [s for s in symbols if (s in eng.extra_symbols) == extra]
            if not batch:
                continue
            owner = eng.supplement if extra else eng
            auto = owner.auto_adjust_on()
            with closing(owner.open_db()) as db:
                for tv in batch:
                    sm = eng.summaries[tv]
                    if sm.get("last_day") == end:
                        value = sm.get("adr20")
                    elif auto or tv in adj or owner.verified_prices.get(tv):
                        frame, _ = owner.load_prices_df(db, tv, adj, auto)
                        if frame is None or end not in frame.index:
                            continue
                        value = round(float(daily_adr(frame.loc[:end])[-1]), 2)
                    else:
                        rows = db.execute("SELECT d,h,l FROM daily WHERE sym=? AND d<=? ORDER BY d DESC LIMIT ?",
                                          (tv, end, ADR_LEN)).fetchall()
                        if len(rows) < ADR_LEN or rows[0][0] != end or any(not h or not l or l <= 0 for _,h,l in rows):
                            continue
                        value = round(100 * (sum(h/l for _,h,l in rows) / ADR_LEN - 1), 2)
                    if value is not None and lo <= value <= hi:
                        matches.add(tv)
        return matches

    def stock_matches(self, symbols, end, adr, spread):
        eng = self.engine
        if adr:
            symbols = self.adr_members(symbols, end, adr)
        if not spread:
            return symbols
        tf, condition = spread
        allowed = {"up": (2,), "down": (-2,), "positive": (1,2), "negative": (-1,-2)}[condition]
        found = set()
        adj, auto = eng.read_adjustments(), eng.auto_adjust_on()
        stamp = pd.Timestamp(end).to_datetime64()
        with closing(eng.open_db()) as db:
            for tv in symbols:
                summary = eng.summaries[tv]
                if summary.get("last_day") == end:
                    if spread_matches(summary, spread):
                        found.add(tv)
                    continue
                # Major and full-universe views share this per-symbol replay cache.
                key = (eng.chart_generation, tf)
                cached = self._spread_cache.get(tv)
                if cached is None or cached[0] != key:
                    if auto or tv in adj or tv in eng.verified_prices or tv in eng.extra_symbols:
                        frame, _ = eng.load_prices_df(db, tv, adj, auto)
                        if frame is None or frame.empty:
                            continue
                    else:
                        # Wilder needs every close, but no OHLCV reconstruction or cliff scan.
                        rows = db.execute("SELECT d,c FROM daily WHERE sym=? ORDER BY d", (tv,)).fetchall()
                        if not rows:
                            continue
                        days, close = zip(*rows)
                        frame = pd.DataFrame({"c": np.asarray(close, dtype=float)},
                                             index=np.asarray(days, dtype="datetime64[ns]"))
                    cached = (key, frame.index.values, spread_signals(frame, tf))
                    self._spread_cache[tv] = cached
                _, dates, signals = cached
                i = dates.searchsorted(stamp)
                if i < len(dates) and dates[i] == stamp and signals[i] in allowed:
                    found.add(tv)
        return found

    def member_window(self, tv, start, end, adr=None, spread=None):
        """Exact session closes on the chart price basis. Never substitute nearby dates."""
        result = self.members(tv)
        if adr or spread:
            matches = self.stock_matches(result["covered"], end, adr, spread)
            result["symbols"] = result["covered"] = [s for s in result["covered"] if s in matches]
        result["prices"] = self._window_prices(result["covered"], start, end)
        result["ranks"] = {t: [self.engine.summaries[t].get(k) for k in ("rs", "rs3m", "rs1m")]
                           for t in result["covered"]}
        return result

    def matrix(self, group, start, end, adr=None, spread=None):
        """Read overlapping constituents just once for the entire category."""
        eng = self.engine
        groups = {tv: g["mem"] for tv, g in eng.idx_data.items() if in_set(g, group)}
        covered = dict.fromkeys(s for members in groups.values() for s in members if s in eng.summaries)
        if adr or spread:
            covered = self.stock_matches(covered, end, adr, spread)
            groups = {tv: [s for s in members if s in covered] for tv, members in groups.items()}
        return {"members": groups, "prices": self._window_prices(covered, start, end)}

    def _window_prices(self, covered, start, end):
        eng = self.engine
        records = {}
        adj = eng.read_adjustments()
        for supplemental in (False, True):
            symbols = [s for s in covered if (s in eng.extra_symbols) == supplemental]
            if not symbols:
                continue
            owner = eng.supplement if supplemental else eng
            auto = owner.auto_adjust_on()
            with closing(owner.open_db()) as db:
                for symbol in symbols:
                    # Verified corrections affect only closes strictly before the boundary.
                    # Recent cross-sections can often skip loading years of corrected history.
                    rules = owner.verified_prices.get(symbol, [])
                    needs_history = not isinstance(rules, list) or any(start < r[0] for r in rules)
                    if auto or symbol in adj or needs_history:
                        # Corporate actions may depend on dates outside the requested window.
                        frame, _ = owner.load_prices_df(db, symbol, adj, auto)
                        prices = {} if frame is None else {
                            day: frame.at[pd.Timestamp(day), "c"] for day in (start, end)
                            if pd.Timestamp(day) in frame.index
                        }
                    else:
                        prices = dict(db.execute(
                            "SELECT d,c FROM daily WHERE sym=? AND d IN (?,?)",
                            (symbol, start, end)))
                    def close(day):
                        value = prices.get(day)
                        return round(float(value), 5) if pd.notna(value) and value > 0 else None
                    records[symbol] = [close(start), close(end), eng.summaries.get(symbol, {}).get("rs")]
        return records

    @staticmethod
    def swing_anchor(frame):
        """Peak-week anchor independent of scanner qualification."""
        _, starts, _ = period_rows(frame.index, "W")
        highs = np.maximum.reduceat(frame["h"].to_numpy(), starts)
        peak = weekly_swing_high(highs)
        if peak is None:
            return None
        i0 = avwap_anchor(frame, "W", frame.index[starts[peak]], "hi")
        return i0 if i0 is not None and (frame["v"].iloc[i0:] > 0).any() else None

    @staticmethod
    def _swing_reference(frame, ends=None):
        i0 = MarketLibrary.swing_anchor(frame)
        if i0 is None:
            return None, None
        av = avwap_daily(frame, i0)
        return frame.index[i0].date().isoformat(), av if ends is None else av[ends]

    def matrix_lines(self, symbols, end, tf, avwap=False):
        """Return at most 60 real closes per visible tile, including a partial week/month."""
        eng = self.engine
        adj = eng.read_adjustments()
        day = end.isoformat()
        lines = {}
        # Daily is unique by (symbol, date). These bounds also cover thinly traded stocks.
        limit = 60 * {"D": 1, "W": 7, "M": 31}[tf]
        # Even the daily view needs the complete 24-week anchor window.
        if avwap:
            limit = max(limit, 24 * 7)
        for supplemental in (False, True):
            batch = [s for s in dict.fromkeys(symbols) if s in eng.summaries
                     and (s in eng.extra_symbols) == supplemental and s not in eng.idx_data]
            if not batch:
                continue
            owner = eng.supplement if supplemental else eng
            auto = owner.auto_adjust_on()
            with closing(owner.open_db()) as db:
                for tv in batch:
                    if auto or tv in adj or tv in owner.verified_prices:
                        frame, _ = owner.load_prices_df(db, tv, adj, auto)
                        if frame is None:
                            continue
                        frame = frame.loc[:day]
                    else:
                        columns = "d,o,h,l,c,v" if avwap else "d,c"
                        rows = db.execute(f"SELECT {columns} FROM daily WHERE sym=? AND d<=? "
                                          "ORDER BY d DESC LIMIT ?", (tv, day, limit)).fetchall()
                        if not rows or rows[0][0] != day:
                            continue
                        frame = pd.DataFrame(rows[::-1], columns=columns.split(","))
                        frame.index = pd.DatetimeIndex(frame.pop("d"))
                    if frame.empty or frame.index[-1].date() != end:
                        continue
                    ends = None if tf == "D" else period_rows(frame.index, tf)[2]
                    series = frame["c"] if ends is None else frame["c"].iloc[ends]
                    closes = [round(float(v), 5) if pd.notna(v) and v > 0 else None
                              for v in series.tail(60)]
                    if avwap:
                        _, av = self._swing_reference(frame, ends)
                        lines[tv] = {"closes": closes, "avwap": None if av is None else
                                     [round(float(v), 6) if pd.notna(v) else None for v in av[-60:]]}
                    else:
                        lines[tv] = closes
        return lines

    def preview(self, tv, end, tf):
        """Apply chart corrections first, then cut off replay before building period candles."""
        eng = self.engine
        owner = eng.supplement if tv in eng.extra_symbols else eng
        with closing(owner.open_db()) as db:
            frame, _ = owner.load_prices_df(db, tv, eng.read_adjustments())
        if frame is None:
            return None
        frame = frame.loc[:end.isoformat()]
        if frame.empty:
            return None
        bars, _, _, ends, _ = resample_ohlcv(frame, tf, end)
        closes = bars["c"].to_numpy(dtype=float)
        overlays = {"ema10": ema_array(closes, 10), "ema20": ema_array(closes, 20)}
        last = frame.index[-1].date().isoformat()
        anchor = None
        # Group volume is not comparable across providers and synthetic baskets.
        if tv not in eng.idx_data:
            anchor, av = self._swing_reference(frame, ends)
            if av is not None:
                overlays["avwap"] = av
        # Slice all series together after full-history calculations.
        bars = bars[["o", "h", "l", "c", "v"]].fillna({"v": 0}).tail(96)
        keep = bars.notna().all(axis=1).to_numpy()
        return {"last": last, "anchor": anchor,
                "lines": {name: [round(float(v), 6) if pd.notna(v) else None
                                 for v in values[-96:][keep]] for name, values in overlays.items()},
                "bars": [[day.date().isoformat(), *map(float, row)]
                         for day, *row in bars[keep].itertuples(name=None)]}

    def pockets(self,body):
        eng=self.engine
        if "scope" in body:
            data,_=eng._resolve_setup_scope(body["scope"])
            base={s["tv"] for s in data}
        else:
            base={t for t in body.get("base",[]) if t in eng.summaries and not t.startswith(("IDX:","BENCH:"))}
        matched=list(dict.fromkeys(t for t in body.get("symbols",[]) if t in base))
        matchset=set(matched)
        # Snapshots keep setup stages, not arbitrary search terms or Radar filters.
        # Only compare a reproducible screen, using today's scope and dismissals.
        previous = None
        before = {}
        prior_hits = set()
        dates = []
        common = set()
        baseline_change = None
        setup, stage = body.get("setup"), body.get("stage", "all")
        if setup and eng.market_asof:
            muted = set(eng.read_dismissed().get(setup, []))
            def passes(value):
                return value is not None and (stage == "all" or value == stage)
            expected = {tv for tv in base - muted
                        if passes(eng.summaries[tv].get("setups", {}).get(setup, {}).get("stage"))}
            if expected == matchset:
                with eng.research.store() as db:
                    dates = [r[0] for r in db.execute("SELECT day FROM snapshots WHERE day < ? ORDER BY day DESC",
                                                      (eng.market_asof,))]
                    day = body.get("compare")
                    if day not in dates:
                        day = dates[0] if dates else None
                    row = db.execute("SELECT day,data FROM snapshots WHERE day=?", (day,)).fetchone()
                if row:
                    previous, snapshot = row
                    before = json.loads(snapshot)
                    common = {tv for tv in base if tv in before and eng.summaries[tv].get("last_day")==eng.market_asof}
                    prior_hits = {tv for tv in common - muted if passes(before[tv].get(setup))}
                    if common:
                        baseline_change = (len(common & matchset) - len(prior_hits)) / len(common)

        def segment(name,members,tv=None,category=None):
            roster=set(members)
            pool=base.intersection(roster)
            hits=[t for t in matched if t in pool]
            paired = pool & common
            return dict(name=name,tv=tv,hits=hits,n=len(pool),total=len(roster),category=category,
                        common=len(paired),current=len(paired & matchset),
                        prior=len(paired & prior_hits) if paired else None)
        result={}
        for kind,lookup in (("sector",self.sectors),("expanded",{**self.sectors,**self.estimated}),("industry",self.industries)):
            grouped=defaultdict(list)
            for tv,label in lookup.items():
                grouped[label].append(tv)
            # Count the entire known roster, including unpriced symbols. US provider
            # classifications use bare tickers, so normalize exchange prefixes first.
            key = code if self.us else lambda tv: tv
            if kind == "industry":
                known = dict(self.book["industry"])
                known.update({key(tv):label for tv,label in self.raw_industry.items()})
            else:
                known = {tv:label.replace("Oil Gas &","Oil, Gas &").replace("Media Entertainment","Media, Entertainment")
                         for tv,label in self.book["sector"].items()}
            known.update({key(tv):label for tv,label in lookup.items()})
            totals = Counter(lookup.values() if getattr(eng, "major_only", False) else known.values())
            focus = self.focus_names.get("industry" if kind=="industry" else "sector") if self.us else None
            result[kind]=[dict(segment(k,v),total=max(len(v),totals[k])) for k,v in grouped.items()
                          if focus is None or k in focus]
        for kind in ("ref","idx"):
            result[kind]=[segment(g["name"],g["mem"],tv,g.get("category")) for tv,g in eng.idx_data.items() if g["g"]==kind]
        return dict(groups=result,n=len(base),hits=len(matchset),previous=previous,dates=dates,
                    asof=eng.market_asof,baseline_change=baseline_change,estimates=len(matchset.intersection(self.estimated)))
