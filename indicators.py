"""
indicators.py - Full-history indicator, resampling, AVWAP, pivot, and alert math for Chartview v12.

Non-negotiable calculation rules (exact parity with v11.1):
  - HA, EMA, RSI spread, haDelta, ADR, Tightness computed on FULL history, then sliced.
  - RSI spread = RSI(5) - RSI(14) (Wilder RMA, SMA seed, 100 when avg loss == 0) on REAL closes only.
  - RSI rail: D uses Weekly state, W uses Monthly state, M and Q have no rail (lookahead_on).
  - haDelta (Dan Valcu) = HA close - HA open, SMA 3, ALWAYS on HA values.
  - ADR% = 100 * (SMA(daily H/L, 20) - 1) on daily real prices. Tightness = ADR(5) / ADR(20).
  - Bar time = first trading day of the period (W-SUN, M, Q). Forming flag on unfinished W/M/Q.
  - AVWAP = cumsum(ohlc4 * vol) / cumsum(vol) from anchor day, daily basis across all timeframes.
"""
import math
from datetime import date, datetime, timezone
import numpy as np
import pandas as pd

CANDLES_TF = {"D": 80, "W": 60, "M": 52, "Q": 52}
RSI_FAST, RSI_SLOW = 5, 14
ADR_LEN = 20
TIGHT_LEN = 5
EMAS = (10, 20, 50, 200)
VOL_SMAS = (10, 20, 50)
HI_LEN = 252
HD_SMA = 3
PERF_LAGS = (5, 21, 63, 126, 252)
CLIFF_DROP = 0.30
CLIFF_YEARS = 6
ADJ_MIN = 0.4
AV_SRC = "ohlc4"
PERIOD_FREQ = {"W": "W-SUN", "M": "M", "Q": "Q"}


def period_rows(index: pd.DatetimeIndex, tf: str):
    """Group sorted daily DatetimeIndex into W-SUN, M, or Q periods."""
    key = index.to_period(PERIOD_FREQ[tf])
    a = key.asi8
    st = np.r_[0, np.nonzero(a[1:] != a[:-1])[0] + 1]
    return key, st, np.r_[st[1:], len(a)] - 1


def period_end(p, tf: str) -> date:
    """Last weekday (Monday to Friday) of period p."""
    end = (p.start_time + pd.Timedelta(days=4)) if tf == "W" else p.end_time.normalize()
    while end.weekday() > 4:
        end -= pd.Timedelta(days=1)
    return end.date()


def resample_ohlcv(df: pd.DataFrame, tf: str, today: date):
    """Fast numpy reduceat resampling. Returns (frame, forming_flag, st, en, key)."""
    last_date = df.index[-1].date()
    if tf == "D":
        return df, False, None, None, None
    key, st, en = period_rows(df.index, tf)
    o = df["o"].to_numpy(dtype=np.float64)
    h = df["h"].to_numpy(dtype=np.float64)
    l = df["l"].to_numpy(dtype=np.float64)
    c = df["c"].to_numpy(dtype=np.float64)
    v = df["v"].to_numpy(dtype=np.float64)
    out = pd.DataFrame(
        {
            "o": o[st],
            "h": np.maximum.reduceat(h, st),
            "l": np.minimum.reduceat(l, st),
            "c": c[en],
            "v": np.add.reduceat(v, st),
        },
        index=pd.DatetimeIndex(df.index[st]).rename(None),
    )
    end = period_end(key[-1], tf)
    forming = (today <= end) and (last_date < end)
    return out, forming, st, en, key


def heiken_ashi(o: np.ndarray, h: np.ndarray, l: np.ndarray, c: np.ndarray):
    """Exact recursive Heiken Ashi over full history."""
    n = len(o)
    hc = (o + h + l + c) * 0.25
    hc_list = hc.tolist()
    ho_list = [0.0] * n
    ho_list[0] = float((o[0] + c[0]) * 0.5)
    for i in range(1, n):
        ho_list[i] = (ho_list[i - 1] + hc_list[i - 1]) * 0.5
    ho = np.array(ho_list, dtype=np.float64)
    hh = np.maximum.reduce([h, ho, hc])
    hl = np.minimum.reduce([l, ho, hc])
    return ho, hh, hl, hc


def ema_array(close: np.ndarray, span: int) -> np.ndarray:
    """Exact recursive EMA matching TradingView and pandas ewm(span=span, adjust=False)."""
    if len(close) == 0:
        return np.empty(0, dtype=np.float64)
    return pd.Series(close).ewm(span=span, adjust=False).mean().to_numpy(dtype=np.float64)


def rsi_wilder(close: np.ndarray, n: int) -> np.ndarray:
    """Pine ta.rsi: Wilder RMA of gains and losses, seeded with SMA of first n changes."""
    c = np.asarray(close, dtype=np.float64)
    out = np.full(len(c), np.nan, dtype=np.float64)
    if len(c) <= n:
        return out
    d = np.diff(c)
    up = np.maximum(d, 0.0)
    dn = np.maximum(-d, 0.0)

    def rma(x):
        y = x[n - 1:].copy()
        y[0] = x[:n].mean()
        return pd.Series(y).ewm(alpha=1.0 / n, adjust=False).mean().to_numpy(dtype=np.float64)

    u, w = rma(up), rma(dn)
    with np.errstate(divide="ignore", invalid="ignore"):
        out[n:] = np.where(w == 0.0, 100.0, np.where(u == 0.0, 0.0, 100.0 - 100.0 / (1.0 + u / w)))
    return out


def rsi_spread(close: np.ndarray) -> np.ndarray:
    return rsi_wilder(close, RSI_FAST) - rsi_wilder(close, RSI_SLOW)


def rail_codes(htf_spread: np.ndarray, htf_periods, ltf_keys) -> np.ndarray:
    v = pd.Series(htf_spread, index=htf_periods).reindex(ltf_keys).to_numpy(dtype=np.float64)
    return np.where(np.isnan(v), 0, np.where(v > 0.0, 1, -1)).astype(np.int8)


def hadelta(ha):
    """Dan Valcu haDelta = HA close - HA open, plus SMA(3)."""
    d = np.asarray(ha[3], dtype=np.float64) - np.asarray(ha[0], dtype=np.float64)
    sma = pd.Series(d).rolling(HD_SMA).mean().to_numpy(dtype=np.float64)
    return d, sma


def daily_adr(df: pd.DataFrame, n: int = ADR_LEN) -> np.ndarray:
    h = df["h"].to_numpy(dtype=np.float64)
    l = df["l"].to_numpy(dtype=np.float64)
    with np.errstate(divide="ignore", invalid="ignore"):
        ratio = np.where(l > 0.0, h / l, np.nan)
    adr = 100.0 * (pd.Series(ratio).rolling(n).mean().to_numpy(dtype=np.float64) - 1.0)
    adr[~np.isfinite(adr)] = np.nan
    return adr


def inside_flags(h: np.ndarray, l: np.ndarray, cnt: int) -> str:
    ib = np.zeros(len(h), dtype=bool)
    if len(h) > 1:
        ib[1:] = (h[1:] <= h[:-1]) & (l[1:] >= l[:-1])
    return "".join("1" if x else "0" for x in ib[-(cnt + 1):])


def tail_round(a: np.ndarray, nd: int, cnt: int) -> list:
    sl = np.asarray(a, dtype=np.float64)[-(cnt + 1):]
    return [None if not math.isfinite(x) else round(float(x), nd) for x in sl]


def tail_sig(a: np.ndarray, cnt: int) -> list:
    sl = np.asarray(a, dtype=np.float64)[-(cnt + 1):]
    return [None if not math.isfinite(x) else float("%.6g" % x) for x in sl]


def adjustment_needed(df: pd.DataFrame, ex: str, fac: float) -> bool:
    k = int(df.index.searchsorted(pd.Timestamp(ex)))
    if k == 0 or k >= len(df):
        return False
    pc = float(df["c"].iat[k - 1])
    if pc <= 0 or fac <= 0:
        return False
    lf = math.log(fac)
    if lf == 0:
        return False
    for col in ("o", "c"):
        val = float(df[col].iat[k])
        if val > 0 and (math.log(val / pc) / lf) >= ADJ_MIN:
            return True
    return False


def apply_adjustments(df: pd.DataFrame, tv: str, adj: dict, log=None) -> pd.DataFrame:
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


def find_cliffs(df: pd.DataFrame, years: int = CLIFF_YEARS) -> list:
    if len(df) < 3:
        return []
    c = df["c"].to_numpy(dtype=np.float64)
    o = df["o"].to_numpy(dtype=np.float64)
    ch = c[1:] / c[:-1] - 1.0
    since = df.index[-1] - pd.Timedelta(days=int(365.25 * years))
    out = []
    for i in np.nonzero(ch <= -CLIFF_DROP)[0]:
        k = i + 1
        if df.index[k] < since:
            continue
        fac = o[k] / c[k - 1]
        if not (0.01 < fac < 1.0):
            fac = c[k] / c[k - 1]
        out.append((df.index[k].date(), round(float(ch[i]) * 100.0, 1), round(float(fac), 3)))
    return out


def prepare_prices(df: pd.DataFrame, tv: str, adj: dict, auto: bool = False, log=None):
    df = apply_adjustments(df, tv, adj, log)
    real = {ex for ex, fac in adj.get(tv, ()) if fac == 1}
    found = [x for x in find_cliffs(df) if str(x[0]) not in real]
    if auto:
        for d_, pct, fac in found:
            df = apply_adjustments(df, tv, {tv: [(str(d_), fac)]})
    return df, found


def avwap_anchor(df: pd.DataFrame, tf: str, d: str, how: str):
    t = pd.Timestamp(d)
    if how == "day" or tf == "D":
        i = int(df.index.searchsorted(t))
        return i if i < len(df) else None
    m = np.nonzero(df.index.to_period(PERIOD_FREQ[tf]) == t.to_period(PERIOD_FREQ[tf]))[0]
    if not len(m):
        return None
    return int(m[np.argmax(df["h"].to_numpy()[m])] if how == "hi" else m[np.argmin(df["l"].to_numpy()[m])])


def avwap_daily(df: pd.DataFrame, i0: int) -> np.ndarray:
    o = df["o"].to_numpy(dtype=np.float64)
    h = df["h"].to_numpy(dtype=np.float64)
    l = df["l"].to_numpy(dtype=np.float64)
    c = df["c"].to_numpy(dtype=np.float64)
    v = df["v"].to_numpy(dtype=np.float64)
    src = (h + l + c) / 3.0 if AV_SRC == "hlc3" else (o + h + l + c) * 0.25
    v = np.where(np.isfinite(v) & (v > 0.0), v, 0.0)
    pv = np.cumsum(src[i0:] * v[i0:])
    cv = np.cumsum(v[i0:])
    av = np.full(len(df), np.nan, dtype=np.float64)
    av[i0:] = np.where(cv > 0.0, pv / np.where(cv > 0.0, cv, 1.0), np.nan)
    return av


def avwap_rows(df: pd.DataFrame, i0: int) -> dict:
    av = avwap_daily(df, i0)
    out = {}
    for tf in ("D", "W", "M", "Q"):
        if tf == "D":
            t, val, ok = df.index, av, np.arange(len(df)) >= i0
        else:
            _, st, en = period_rows(df.index, tf)
            t, val, ok = df.index[st], av[en], en >= i0
        n = CANDLES_TF[tf] + 1
        t, val, ok = t[-n:], val[-n:], ok[-n:]
        out[tf] = [
            [t[j].strftime("%Y-%m-%d"), round(float(val[j]), 2)]
            for j in range(len(t))
            if ok[j] and math.isfinite(val[j])
        ]
    return out


def pivot_level(df: pd.DataFrame, tf: str, d: str):
    t = pd.Timestamp(d)
    if tf == "D":
        return round(float(df["c"].loc[t]), 4) if t in df.index else None
    m = df.index.to_period(PERIOD_FREQ[tf]) == t.to_period(PERIOD_FREQ[tf])
    return round(float(df["c"].to_numpy()[m][-1]), 4) if m.any() else None


def compute_symbol(df: pd.DataFrame, tv: str, yf_sym: str, today: date, av_anchors=None, idx_meta=None, need_chart: bool = True):
    """
    Compute compact summary (~1.2 KB for instant filtering/sorting) and optionally full 4-TF chart payload.
    Setting need_chart=False during batch metric caching skips packing 80+ bars of OHLC/vol/rail lists.
    """
    ex, name = tv.split(":", 1)
    c_daily = df["c"].to_numpy(dtype=np.float64)
    h_daily = df["h"].to_numpy(dtype=np.float64)
    l_daily = df["l"].to_numpy(dtype=np.float64)

    last_close = round(float(c_daily[-1]), 2)
    chg = round(float((c_daily[-1] / c_daily[-2] - 1.0) * 100.0), 2) if len(c_daily) > 1 else None
    h52 = float(h_daily[-HI_LEN:].max())
    pct_52wh = round((float(c_daily[-1]) / h52 - 1.0) * 100.0, 2)
    perf = [round((float(c_daily[-1]) / float(c_daily[-1 - n]) - 1.0) * 100.0, 2) if len(c_daily) > n else None for n in PERF_LAGS]
    ath = float(h_daily.max())
    dath = round((float(c_daily[-1]) / ath - 1.0) * 100.0, 2)
    last_day = df.index[-1].strftime("%Y-%m-%d")

    ad_d = daily_adr(df, ADR_LEN)
    ad_fast = daily_adr(df, TIGHT_LEN)
    with np.errstate(divide="ignore", invalid="ignore"):
        tr_d = np.where(ad_d > 0.0, ad_fast / ad_d, np.nan)

    timeframes = ("D", "W", "M", "Q")
    res = {tf: resample_ohlcv(df, tf, today) for tf in timeframes}

    path_old_ath = {}
    sp = {}
    for tf in timeframes:
        fr = res[tf][0]
        fh = fr["h"].to_numpy(dtype=np.float64)
        fc = fr["c"].to_numpy(dtype=np.float64)
        path_old_ath[tf] = round(float(fh[:-1].max()), 4) if len(fh) > 1 else None
        sp[tf] = rsi_spread(fc)

    disp_name = idx_meta["name"] if idx_meta else name
    hl_ratio_tail = (h_daily / np.where(l_daily > 0, l_daily, np.nan))[-(CANDLES_TF["D"] + 1):]
    summary = {
        "tv": tv, "ex": ex, "s": disp_name,
        "last": last_close, "last_day": last_day, "chg": chg,
        "h52": round(h52, 2), "pct_52wh": pct_52wh, "perf": perf,
        "ath": round(ath, 4), "dath": dath, "path": path_old_ath,
        "adr20": None if not math.isfinite(ad_d[-1]) else round(float(ad_d[-1]), 2),
        "tight": None if not math.isfinite(tr_d[-1]) else round(float(tr_d[-1]), 3),
        "hlr": [None if not math.isfinite(x) else round(float(x), 5) for x in hl_ratio_tail],
        "tf": {},
    }
    if idx_meta:
        summary["k"] = "idx"
        summary["g"] = idx_meta.get("g", "idx")
        summary["n"] = idx_meta["n"]
        summary["br"] = idx_meta["br"]

    chart = None
    if need_chart:
        wk_key = df.index.to_period("W-SUN")
        rail = {
            "D": rail_codes(sp["W"], wk_key.unique(), wk_key),
            "W": rail_codes(sp["M"], df.index.to_period("M").unique(), res["W"][0].index.to_period("M")),
            "M": np.empty(0, dtype=np.int8),
            "Q": np.empty(0, dtype=np.int8),
        }
        chart = {
            "tv": tv, "ex": ex, "s": disp_name, "yf": yf_sym,
            "last": last_close, "last_day": last_day, "chg": chg,
            "h52": round(h52, 2), "pct_52wh": pct_52wh, "perf": perf,
            "ath": round(ath, 4), "dath": dath, "path": path_old_ath,
        }
        if idx_meta:
            chart.update({"k": "idx", "s": idx_meta["name"], "list": idx_meta["list"], "n": idx_meta["n"], "br": idx_meta["br"]})
            if idx_meta.get("g") == "ind":
                chart.update({"g": "ind", "mem": idx_meta["mem"]})

    for tf in timeframes:
        fr, forming, st, en, _ = res[tf]
        cnt = CANDLES_TF[tf]
        fo = fr["o"].to_numpy(dtype=np.float64)
        fh = fr["h"].to_numpy(dtype=np.float64)
        fl = fr["l"].to_numpy(dtype=np.float64)
        fc = fr["c"].to_numpy(dtype=np.float64)

        ha = heiken_ashi(fo, fh, fl, fc)
        hd_v, hs_v = hadelta(ha)

        ema_dict = {}
        ema_tail8 = {}
        for n in EMAS:
            ea = ema_array(fc, n)
            ema_tail8[str(n)] = tail_round(ea, 2, 7)
            if need_chart:
                ema_dict[str(n)] = tail_round(ea, 2, cnt)

        ib_c = inside_flags(fh, fl, cnt if need_chart else 7)
        ib_h = inside_flags(ha[1], ha[2], cnt if need_chart else 7)
        hd_tail8 = tail_sig(hd_v, 7)
        hs_tail8 = tail_sig(hs_v, 7)
        r_tail8 = tail_round(sp[tf], 2, 7)

        summary["tf"][tf] = {
            "f": 1 if forming else 0,
            "cc": [round(float(x), 2) for x in fc[-8:]],
            "ch": [round(float(x), 2) for x in fh[-8:]],
            "hc": [round(float(x), 2) for x in ha[3][-8:]],
            "e": ema_tail8,
            "r": r_tail8,
            "hd": hd_tail8,
            "hs": hs_tail8,
            "ib": ib_c[-8:],
            "ibh": ib_h[-8:],
        }

        if need_chart:
            fv = fr["v"].to_numpy(dtype=np.float64)
            f_tail = fr.iloc[-(cnt + 1):]
            dates = [d.strftime("%Y-%m-%d") for d in f_tail.index]
            n_tail = len(dates)
            c_mat = np.round(np.column_stack([fo[-n_tail:], fh[-n_tail:], fl[-n_tail:], fc[-n_tail:]]), 2).tolist()
            h_mat = np.round(np.column_stack([ha[0][-n_tail:], ha[1][-n_tail:], ha[2][-n_tail:], ha[3][-n_tail:]]), 2).tolist()
            v_ser = pd.Series(fv)
            vs_dict = {str(n): tail_round(v_ser.rolling(n).mean().to_numpy(dtype=np.float64), 0, cnt) for n in VOL_SMAS}
            ad_tf = ad_d if tf == "D" else ad_d[en]
            tr_tf = tr_d if tf == "D" else tr_d[en]

            chart[tf] = {
                "c": [[dates[i]] + c_mat[i] for i in range(n_tail)],
                "h": [[dates[i]] + h_mat[i] for i in range(n_tail)],
                "ib": ib_c,
                "ibh": ib_h,
                "hd": tail_sig(hd_v, cnt),
                "hs": tail_sig(hs_v, cnt),
                "v": [round(float(x), 0) for x in fv[-n_tail:]],
                "vs": vs_dict,
                "e": ema_dict,
                "r": tail_round(sp[tf], 2, cnt),
                "a": tail_round(ad_tf, 2, cnt),
                "t": tail_round(tr_tf, 3, cnt),
                "rail": [int(x) for x in rail[tf][-(cnt + 1):]] if len(rail[tf]) else [],
                "f": 1 if forming else 0,
            }

    if need_chart and av_anchors:
        av_out = {}
        for a_ in av_anchors:
            i0 = avwap_anchor(df, "D", a_["d"], "day")
            if i0 is not None:
                av_out[a_["d"]] = avwap_rows(df, i0)
        if av_out:
            chart["av"] = av_out

    return chart, summary


def bar_final(d: date, market: str = "", now=None) -> bool:
    """True when daily bar of date d is finished (India after 16:30 IST, US after 21:30 UTC)."""
    now = now or datetime.now(timezone.utc)
    hh, mm = (21, 30) if market else (11, 0)
    return now >= datetime(d.year, d.month, d.day, hh, mm, tzinfo=timezone.utc)


def _period_info(df: pd.DataFrame, tf: str):
    key, st, en = period_rows(df.index, tf)
    codes = np.repeat(np.arange(len(st)), en - st + 1)
    pclose = df["c"].to_numpy(dtype=np.float64)[en]
    lastday = df.index.values[en]
    complete = np.ones(len(st), dtype=bool)
    complete[-1] = pd.Timestamp(lastday[-1]).date() >= period_end(key[-1], tf)
    return codes, pclose, lastday, complete


def _hd_points(df: pd.DataFrame, a: dict, since: date):
    dates = [t.date() for t in df.index]
    val = (lambda d, s: d - s) if a["ref"] == "sma" else (lambda d, s: d)
    if a["tf"] == "D":
        ha = heiken_ashi(df["o"].to_numpy(float), df["h"].to_numpy(float), df["l"].to_numpy(float), df["c"].to_numpy(float))
        d, s = hadelta(ha)
        return [(dates[i], val(d[i], s[i])) for i in range(len(d))]
    fr, _, _, _, _ = resample_ohlcv(df, a["tf"], date(2100, 1, 1))
    codes, pclose, lastday, complete = _period_info(df, a["tf"])
    if len(fr) != len(pclose):
        return []
    ha = heiken_ashi(fr["o"].to_numpy(float), fr["h"].to_numpy(float), fr["l"].to_numpy(float), fr["c"].to_numpy(float))
    d, s = hadelta(ha)
    if not a["live"]:
        return [(pd.Timestamp(lastday[k]).date(), val(d[k], s[k])) for k in range(len(d)) if complete[k]]
    ho, po = ha[0], fr["o"].to_numpy(float)
    ph = pd.Series(df["h"].to_numpy(float)).groupby(codes).cummax().to_numpy(float)
    pl = pd.Series(df["l"].to_numpy(float)).groupby(codes).cummin().to_numpy(float)
    c = df["c"].to_numpy(float)
    i0 = max(0, int(np.searchsorted(df.index.values, np.datetime64(since, "ns"), side="right")) - 1)
    out = []
    for i in range(i0, len(c)):
        k = codes[i]
        di = (po[k] + ph[i] + pl[i] + c[i]) * 0.25 - ho[k]
        si = (d[k - 2] + d[k - 1] + di) / 3.0 if k >= 2 else float("nan")
        out.append((dates[i], val(di, si)))
    return out


def alert_points(df: pd.DataFrame, a: dict, since: date):
    c = df["c"].to_numpy(dtype=np.float64)
    dates = [t.date() for t in df.index]
    if a["type"] == "hd":
        return _hd_points(df, a, since)
    if a["type"] == "av":
        i0 = avwap_anchor(df, "D", a["ad"], "day")
        if i0 is None:
            return []
        av = avwap_daily(df, i0)
        if a["tf"] == "D" or a["live"]:
            return list(zip(dates, c - av))
        _, pclose, lastday, complete = _period_info(df, a["tf"])
        _, _, en = period_rows(df.index, a["tf"])
        return [(pd.Timestamp(lastday[k]).date(), pclose[k] - av[en[k]]) for k in range(len(pclose)) if complete[k]]
    if a["type"] == "price" and (a["tf"] == "D" or a["live"]):
        return list(zip(dates, c))
    if a["type"] == "rsi" and a["tf"] == "D":
        return list(zip(dates, rsi_spread(c)))
    codes, pclose, lastday, complete = _period_info(df, a["tf"])
    if not a["live"]:
        v = pclose if a["type"] == "price" else rsi_spread(pclose)
        return [(pd.Timestamp(lastday[k]).date(), v[k]) for k in range(len(pclose)) if complete[k]]
    i0 = max(0, int(np.searchsorted(df.index.values, np.datetime64(since, "ns"), side="right")) - 1)
    return [(dates[i], rsi_spread(np.append(pclose[:codes[i]], c[i]))[-1]) for i in range(i0, len(c))]


def find_events(pts, a: dict, since: date):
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
        if not math.isfinite(v):
            prev = None
            continue
        if prev is not None and d > since and test(v) and not test(prev):
            out.append((d, v))
        prev = v
    return out


def alert_progress(fin: pd.DataFrame, a: dict) -> str:
    if a["tf"] == "D" or a["live"]:
        return fin.index[-1].date().isoformat()
    _, _, lastday, complete = _period_info(fin, a["tf"])
    done = lastday[complete]
    return pd.Timestamp(done[-1]).date().isoformat() if len(done) else a["from"]


def alert_text(e: dict) -> str:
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
