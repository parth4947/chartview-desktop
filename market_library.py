"""Keep exchange price series independent of the user's equal-weight groups."""
from collections import defaultdict
from contextlib import closing
from datetime import date
from statistics import median
import pandas as pd
import hashlib
import sqlite3
import json

from indicators import compute_symbol
from market_sources import read_book, refresh_prices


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
        from collections import Counter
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
        if self.us and not inds:
            groups=defaultdict(list)
            for tv,name in self.industries.items():
                if tv in eng.export_symbols:groups[name].append(tv)
            return [{"name":k,"symbols":v} for k,v in sorted(groups.items()) if len(v)>=5]
        return inds

    def populate(self,out,db):
        eng=self.engine
        known={code(tv):tv for tv in eng.summaries if not tv.startswith(("IDX:","BENCH:"))}
        for item in self.book["items"]:
            tv="IDX:REF_"+item["link"].split(":")[1]
            bars=item["bars"]
            if not bars:
                continue
            df=pd.DataFrame(bars,columns=["date","o","h","l","c","v"])
            df.index=pd.to_datetime(df.pop("date"))
            def resolve(t):
                if not self.us or t.startswith("OTHER:"):return t
                return known.get(code(t),t)
            members=list(dict.fromkeys(resolve(t) for t in item["mem"]))
            covered=[t for t in members if t in eng.summaries]
            stocks=[eng.summaries[t] for t in covered]
            rs=[s["rs"] for s in stocks if s.get("rs") is not None]
            meta={k:item[k] for k in ("category","major","name","kind","link","source")}
            meta.update(g="ref",list="",df=df,n=len(members),mem=members,covered=covered,
                        checked=item.get("checked",self.book["member_date"]),
                        med_rs=int(median(rs)) if rs else None,
                        br=[sum(bool(s.get("breadth",{}).get("w10")) for s in stocks),len(covered)])
            out[tv]=meta
            sm=self.summary(db,tv,meta,date.today())
            sm.update(s=item["name"],rs=meta["med_rs"])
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

    def member_window(self, tv, start, end):
        """Exact session closes on the chart price basis. Never substitute nearby dates."""
        eng = self.engine
        result = self.members(tv)
        records = {}
        adj = eng.read_adjustments()
        for supplemental in (False, True):
            symbols = [s for s in result["covered"] if (s in eng.extra_symbols) == supplemental]
            if not symbols:
                continue
            owner = eng.supplement if supplemental else eng
            auto = owner.auto_adjust_on()
            with closing(owner.open_db()) as db:
                for symbol in symbols:
                    if auto or symbol in adj or symbol in owner.verified_prices:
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
        result["prices"] = records
        return result

    def pockets(self,body):
        eng=self.engine
        if "scope" in body:
            data,_=eng._resolve_setup_scope(body["scope"])
            base={s["tv"] for s in data}
        else:
            base={t for t in body.get("base",[]) if t in eng.summaries and not t.startswith(("IDX:","BENCH:"))}
        matched=list(dict.fromkeys(t for t in body.get("symbols",[]) if t in base))
        matchset=set(matched)
        def segment(name,members,tv=None):
            pool=base.intersection(members)
            hits=[t for t in matched if t in pool]
            return dict(name=name,tv=tv,hits=hits,n=len(pool))
        result={}
        for kind,lookup in (("sector",self.sectors),("expanded",{**self.sectors,**self.estimated}),("industry",self.industries)):
            grouped=defaultdict(list)
            for tv in base:
                if tv in lookup:grouped[lookup[tv]].append(tv)
            result[kind]=[segment(k,v) for k,v in grouped.items()]
        for kind in ("ref","idx"):
            result[kind]=[segment(g["name"],g["mem"],tv) for tv,g in eng.idx_data.items() if g["g"]==kind]
        return dict(groups=result,n=len(base),hits=len(matchset),estimates=len(matchset.intersection(self.estimated)))


    def coverage_symbols(self):
        import sqlite3
        from contextlib import closing
        import market_sources
        path=market_sources.ROOT/"coverage.sqlite"
        if not path.exists():return set()
        with closing(sqlite3.connect(path.as_uri()+"?mode=ro",uri=True)) as aux, closing(self.engine.open_db()) as main:
            seen={tv for tv, in main.execute("SELECT tv FROM symbols")}
            return {tv for tv, in aux.execute("SELECT tv FROM symbols") if tv not in seen}

    def load_coverage(self,fetch,full,console):
        """Keep supplemental US histories out of shared prices and input lists."""
        from copy import copy
        from collections import OrderedDict
        import market_sources
        from chart_cache import ChartCache
        eng=self.engine
        symbols=self.coverage_symbols()
        if not symbols:return []
        aux=copy(eng)
        aux.db_path=market_sources.ROOT/"coverage.sqlite"
        aux.prepared=ChartCache(eng.prepared.path.parent/"coverage_charts.sqlite")
        aux.summaries={}
        aux.supplement=None
        aux.extra_symbols=set()
        aux.chart_lru=OrderedDict()
        aux.idx_data={}
        issues=[]
        if fetch:
            issues.extend(aux.update_cache(sorted(symbols),full=full,console=console))
        issues.extend(aux._refresh_metrics(sorted(symbols),console=False))
        with eng.lock:
            eng.supplement=aux
            eng.summaries.update(aux.summaries)
            eng.extra_symbols=set(aux.summaries)
        return issues

