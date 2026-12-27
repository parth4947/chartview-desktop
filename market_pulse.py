"""Historical participation for the current universe and read-only grid replay."""
from bisect import bisect_left
from contextlib import closing
from datetime import date, timedelta
import sqlite3
from threading import Lock

import numpy as np
import pandas as pd

from indicators import (HI_LEN, _px_decimals, avwap_rows, compute_symbol, ema_array,
                        period_rows, rs_ranks, weighted_rs)


EMA_KEYS = ("e10", "e20", "e50", "e200", "w10")
KEYS = EMA_KEYS + ("adv", "dec", "hi52", "lo52")
WINDOW = 252


def participation(frame):
    """Pack dated observations after computing indicators on all stored prices."""
    n = len(frame)
    close = frame.c.to_numpy(float)
    first = max(0, n - WINDOW)
    c = close[first:]
    age = np.arange(first + 1, n + 1)
    displayed = np.array([round(float(x), _px_decimals(x)) for x in c])
    flags, eligible = [], []
    for span in (10, 20, 50, 200):
        eligible.append(age >= span)
        flags.append(eligible[-1] & (displayed > ema_array(close, span)[first:]))

    # Earlier sessions in the current week must never see Friday's close.
    # A partial week's close is above its updated EMA iff above the prior EMA.
    _, starts, ends = period_rows(frame.index, "W")
    prior = np.r_[np.nan, ema_array(close[ends], 10)[:-1]]
    week = np.searchsorted(starts, age - 1, side="right") - 1
    eligible.append(week >= 9)
    flags.append(eligible[-1] & (c > prior[week]))

    prev = np.r_[np.nan, close[:-1]][first:]
    with np.errstate(divide="ignore", invalid="ignore"):
        change = np.round(100 * (c / prev - 1), 2)
    high = frame.h.iloc[max(0, first - HI_LEN + 1):].rolling(HI_LEN, min_periods=1).max().to_numpy()[-len(c):]
    low = frame.l.iloc[max(0, first - HI_LEN + 1):].rolling(HI_LEN, min_periods=1).min().to_numpy()[-len(c):]
    flags.extend([change > 0, change < 0, (age >= 200) & (frame.h.to_numpy()[first:] >= high * .999),
                  (age >= 200) & (frame.l.to_numpy()[first:] <= low * 1.001)])
    bits = sum(a.astype(np.int32) << i for i, a in enumerate(flags + eligible))
    days = frame.index[first:].to_numpy().astype("datetime64[D]").astype(np.int32)
    return np.column_stack((days, bits))


def aggregate(rows):
    if not rows:
        return {"history": [], "shifts": {}}
    calendar = np.unique(np.concatenate([r[:,0] for r in rows.values()]))[-WINDOW:]
    flags = np.full((len(rows), len(calendar)), -1, dtype=np.int32)
    for i, series in enumerate(rows.values()):
        data = series[series[:,0] >= calendar[0]]
        flags[i, np.searchsorted(calendar, data[:,0])] = data[:,1]
    present = flags >= 0
    counts = present.sum(axis=0)
    flags[~present] = 0
    dates = calendar.astype("datetime64[D]").astype(str).tolist()
    history = [dict(day=day, total=int(counts[i])) for i, day in enumerate(dates)]
    shifts = {}
    names = np.array(list(rows))
    for j, key in enumerate(KEYS):
        above = (flags & (1 << j)) != 0
        for entry, num in zip(history, above.sum(axis=0)):
            entry[key] = int(num)
        if j < len(EMA_KEYS) and len(history) > 5:
            ready = (flags & (1 << (len(KEYS)+j))) != 0
            both = ready[:,-6] & ready[:,-1]
            shifts[key] = dict(
                gained=names[both & ~above[:,-6] & above[:,-1]].tolist(),
                lost=names[both & above[:,-6] & ~above[:,-1]].tolist(),
                compared=int(both.sum()))
    return dict(history=history, shifts=shifts)


class BreadthHistory:
    def __init__(self):
        self.lock = Lock()
        self.update_lock = Lock()
        self.results = {}
        self.updated = {}

    def remember(self, tv, revision, frame):
        # Reuse the already adjusted history from EOD. Never wait on a
        # concurrent Overview request while the engine is updating.
        data = participation(frame).tobytes()
        with self.update_lock:
            self.updated[tv] = ("1:" + revision, data)

    def get(self, eng):
        with self.lock:
            names = tuple(t for t in eng.export_symbols if t in eng.summaries and not t.startswith(("IDX:", "BENCH:")))
            if not names:
                names = tuple(t for t in eng.summaries if not t.startswith(("IDX:", "BENCH:")))
            key = (eng.chart_generation, names)
            if key in self.results:
                return self.results[key]
            path = eng.prepared.path.with_name("breadth_" + (eng.market or "in") + ".sqlite")
            rows = {}
            adj, auto = eng.read_adjustments(), eng.auto_adjust_on()
            with closing(eng.open_db()) as prices, closing(sqlite3.connect(path)) as cache:
                cache.execute("CREATE TABLE IF NOT EXISTS history(tv TEXT PRIMARY KEY, rev TEXT, series BLOB)")
                with self.update_lock:
                    updates, self.updated = self.updated, {}
                if updates:
                    cache.executemany("INSERT OR REPLACE INTO history VALUES (?,?,?)",
                                      ((tv, rev, data) for tv, (rev, data) in updates.items()))
                    cache.commit()
                stored = {tv:(rev, data) for tv, rev, data in cache.execute("SELECT * FROM history")}
                for i, tv in enumerate(names):
                    rev = "1:" + eng.prepared.revision(prices, tv, eng._adj_sig(tv, adj))
                    old, blob = stored.get(tv, (None, None))
                    if old == rev and blob and len(blob) % 8 == 0:
                        rows[tv] = np.frombuffer(blob, dtype=np.int32).reshape(-1, 2)
                        continue
                    frame, _ = eng.load_prices_df(prices, tv, adj, auto)
                    if frame is None or frame.empty:
                        continue
                    rows[tv] = participation(frame)
                    cache.execute("INSERT OR REPLACE INTO history VALUES (?,?,?)", (tv, rev, rows[tv].tobytes()))
                    if i % 100 == 99:
                        cache.commit()
                cache.commit()
            result = aggregate(rows)
            if len(self.results) >= 2:
                self.results.clear()
            self.results[key] = result
            return result


class TrackerRanks:
    """One bounded price window shared by all group families and Major views."""
    def __init__(self):
        self.lock = Lock()
        self.key = None
        self.history_lock = Lock()
        self.blocks = {}
        self.history_key = None

    def history(self, eng, tv, start, end):
        """Daily 3M/1M ranks. Share compact two-year blocks across charts and replay."""
        with eng.lock:
            names = tuple(t for t in eng.summaries if not t.startswith(("IDX:", "BENCH:")))
            if tv not in names:
                return []
            key = eng.chart_generation, names
            latest = eng.market_asof
            summary = eng.summaries[tv]
            live = [summary.get("rs3m"), summary.get("rs1m")]
        rows = []
        with self.history_lock:
            if key != self.history_key:
                self.blocks.clear()
                self.history_key = key
            for year in range(start.year - start.year % 2, end.year+1, 2):
                if year not in self.blocks:
                    if len(self.blocks) >= 9:
                        del self.blocks[next(iter(self.blocks))]
                    self.blocks[year] = self._block(eng, names, year)
                dates, ranks = self.blocks[year].get(tv, ((), ()))
                for d, pair in zip(dates, ranks):
                    if start.isoformat() <= d <= end.isoformat():
                        a, b = live if d == latest else pair
                        rows.append([d, int(a) if a else None, int(b) if b else None])
        return rows

    @staticmethod
    def _block(eng, names, year):
        first, stop = f"{year:04}-01-01", f"{year+2:04}-01-01"
        adj, auto = eng.read_adjustments(), eng.auto_adjust_on()
        days = {}
        positions = {}
        # Each symbol uses its own session lags, including sparse trading histories.
        scores = np.full((2, 731, len(names)), np.nan)
        with closing(eng.open_db()) as db:
            for col, tv in enumerate(names):
                if auto or tv in adj or tv in eng.verified_prices or tv in eng.extra_symbols:
                    frame, _ = eng.load_prices_df(db, tv, adj, auto)
                    if frame is None:
                        continue
                    series = frame.c.loc[:f"{year+1:04}-12-31"].tail(731+63)
                    dates, closes = series.index.strftime("%Y-%m-%d").tolist(), series.tolist()
                else:
                    rows = db.execute("SELECT d,c FROM daily WHERE sym=? AND d<? ORDER BY d DESC LIMIT 794",
                                      (tv, stop)).fetchall()
                    if not rows:
                        continue
                    dates, closes = zip(*reversed(rows))
                i = bisect_left(dates, first)
                if i == len(dates):
                    continue
                idx = np.array([days.setdefault(d, len(days)) for d in dates[i:]])
                positions[tv] = (dates[i:], idx, col)
                for k, lag, scale, decimals in ((0,63,1,5), (1,21,100,2)):
                    j = max(lag, i)
                    if j < len(dates):
                        scores[k, idx[j-i:], col] = [round((closes[n]/closes[n-lag]-1)*scale, decimals)
                                                       for n in range(j,len(dates))]
        # Average tied positions and map to 1–99 exactly as rs_ranks. Zero means missing.
        packed = np.zeros((len(days), len(names), 2), dtype=np.uint8)
        for k in range(2):
            frame = pd.DataFrame(scores[k,:len(days)])
            order = frame.rank(axis=1, method="average").to_numpy()
            count = frame.count(axis=1).to_numpy()[:,None]
            values = 1 + 98*(order-1)/np.maximum(count-1, 1)
            packed[:,:,k] = np.where((count>1) & np.isfinite(order), np.rint(values), 0)
        return {tv:(dates, packed[idx,col]) for tv,(dates,idx,col) in positions.items()}

    def get(self, eng, day):
        with eng.lock:
            stocks = {tv: s for tv, s in eng.summaries.items() if not tv.startswith(("IDX:", "BENCH:"))}
            if day == eng.market_asof:
                return {tv: (s.get("rs"), s.get("rs3m"), s.get("rs1m")) for tv, s in stocks.items()}
            key = (eng.chart_generation, tuple(stocks))
        with self.lock:
            if key != self.key or not self.first <= day <= self.last:
                # Amortize database reads across adjacent replay steps. The extra
                # calendar days bound the maximum additional daily observations.
                center = date.fromisoformat(day)
                first = (center - timedelta(days=35)).isoformat()
                last = (center + timedelta(days=70)).isoformat()
                prices = {}
                adj, auto = eng.read_adjustments(), eng.auto_adjust_on()
                with closing(eng.open_db()) as db:
                    for tv in stocks:
                        if auto or tv in adj or tv in eng.verified_prices or tv in eng.extra_symbols:
                            frame, _ = eng.load_prices_df(db, tv, adj, auto)
                            if frame is None:
                                continue
                            frame = frame.loc[:last].tail(253 + 105)
                            prices[tv] = (frame.index.strftime("%Y-%m-%d").tolist(), frame.c.tolist())
                        else:
                            rows = db.execute("SELECT d,c FROM daily WHERE sym=? AND d<=? "
                                              "ORDER BY d DESC LIMIT ?", (tv, last, 253 + 105)).fetchall()
                            if rows:
                                prices[tv] = tuple(zip(*reversed(rows)))
                self.prices, self.first, self.last, self.key = prices, first, last, key
            annual, quarter, month = {}, {}, {}
            for tv, (dates, closes) in self.prices.items():
                i = bisect_left(dates, day)
                if i == len(dates) or dates[i] != day or i < 21:
                    continue
                # Match the precision of the live summary's perf[1] and rs3m_raw.
                month[tv] = round((closes[i] / closes[i-21] - 1) * 100, 2)
                if i >= 63:
                    quarter[tv] = round(closes[i] / closes[i-63] - 1, 5)
                    annual[tv] = weighted_rs(closes, i)
            ranks = [rs_ranks(scores) for scores in (annual, quarter, month)]
            return {tv: tuple(r.get(tv) for r in ranks) for tv in month}


def forward_bars(full, start, tv, group, anchors):
    """Compute on complete history. Pack only periods ending after the replay cut."""
    limits = {"D": len(full) - start - 1}
    closing_days = {}
    for tf in "WMQ":
        _, starts, ends = period_rows(full.index, tf)
        first = int(np.searchsorted(ends, start))
        limits[tf] = len(ends) - first - 1
        if starts[first] < start:
            # Keep the solid developing candle. Date its later outcome at the
            # last session of that period so both fit on a single time axis.
            closing_days[tf] = full.index[ends[first]].date().isoformat()
    chart, _ = compute_symbol(full, tv, "", full.index[-1].date(), idx_meta=group,
                              av_anchors=anchors, cached_setups={}, limits=limits)
    for tf, stamp in closing_days.items():
        for kind in ("c", "h"):
            chart[tf][kind][0][0] = stamp
        for av in chart.get("av", {}).values():
            if av[tf]:
                av[tf][0][0] = stamp
    return {key: chart[key] for key in ("D", "W", "M", "Q", "av") if key in chart}


def grid_frame(eng, body):
    """Use a fixed page and its requested daily anchors without running a scan."""
    symbols = body.get("symbols")
    if not isinstance(symbols, list) or not 1 <= len(symbols) <= 9 or any(
            not isinstance(tv, str) or tv not in eng.summaries for tv in symbols):
        raise ValueError("Choose a page with up to nine available charts.")
    symbols = list(dict.fromkeys(symbols))
    anchors = body.get("anchors", {})
    if not isinstance(anchors, dict) or not anchors.keys() <= set(symbols):
        raise ValueError("Choose anchors on the current page.")
    for dates in anchors.values():
        # Three drawings plus the optional swing-high preview on a setup chart.
        if not isinstance(dates, list) or len(dates) > 4:
            raise ValueError("Too many AVWAP anchors.")
        for anchor in dates:
            if not isinstance(anchor, str) or date.fromisoformat(anchor).isoformat() != anchor:
                raise ValueError("Invalid AVWAP date.")
    day = date.fromisoformat(body["day"]) if body.get("day") else None
    charts, dates = {}, []
    with closing(eng.open_db()) as db:
        if not day:
            sessions = set()
            for tv in symbols:
                if tv in eng.idx_data:
                    sessions.update(eng.idx_data[tv]["df"].index.strftime("%Y-%m-%d"))
                else:
                    if tv in eng.extra_symbols:
                        with closing(eng.supplement.open_db()) as other:
                            sessions.update(d for d, in other.execute("SELECT d FROM daily WHERE sym=?", (tv,)))
                    else:
                        sessions.update(d for d, in db.execute("SELECT d FROM daily WHERE sym=?", (tv,)))
            dates = sorted(sessions)
            if not dates:
                raise ValueError("No sessions available.")
            day = date.fromisoformat(dates[-1])
        adj, auto = eng.read_adjustments(), eng.auto_adjust_on()
        for tv in symbols:
            # Corrections can depend on a later corporate action. Apply those
            # on the chart basis, then cut before calculating any indicators.
            forward = body.get("forward") is True
            through = None if forward or auto or tv in adj else day.isoformat()
            frame, _ = eng.load_prices_df(db, tv, adj, auto, through=through)
            if frame is None:
                continue
            full = frame
            frame = full.loc[:day.isoformat()]
            if frame.empty:
                continue
            group = eng.idx_data.get(tv)
            # Sample the developing W/M/Q lines from the truncated daily frame.
            # Filtering completed weekly points by their start date leaks future volume.
            requested = [{"d": d} for d in dict.fromkeys(anchors.get(tv, []))
                         if d <= day.isoformat() and d in frame.index]
            chart, _ = compute_symbol(frame, tv, "", day, idx_meta=group,
                                      av_anchors=requested, cached_setups={})
            if body.get("swing_preview") is True and not group:
                peak = eng.library.swing_anchor(frame)
                if peak is not None:
                    chart["preview_av"] = dict(d=frame.index[peak].date().isoformat(), rows=avwap_rows(frame, peak))
                    requested.append({"d": chart["preview_av"]["d"]})
            if forward and len(full) > len(frame):
                chart["forward"] = forward_bars(full, len(frame), tv, group, requested)
            for key in ("br", "mem", "setups"):
                chart.pop(key, None)
            charts[tv] = chart
    return dict(day=day.isoformat(), dates=dates, charts=charts)
