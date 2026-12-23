"""
indicators.py - Full-history indicator, resampling, AVWAP, pivot, alert, RS, JdK RRG, and swing setup math for Chartview v14.

Non-negotiable calculation rules (exact parity with v11.1 / v12):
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

SETUP_CATALOG = [
    {
        "id": "rising_cup",
        "name": "Weekly Rising Cup + AVWAP",
        "tag": "Signature",
        "desc": "Prior uptrend (>10W EMA), multi-week pullback (5-40%), turning up (1st or 2+ rising weekly closes within -3% of Swing-High AVWAP) or tight/inside pause week holding >= -1% of AVWAP.",
    },
    {
        "id": "ha_coil_w",
        "name": "Weekly HA Coil",
        "tag": "HA Coil",
        "desc": "Prior weekly impulse (+22%+ with 2+ strong green HA bars) followed by 3-9 finished tight Weekly HA indecision bars above rising 10W/30W EMA; forming inside box or fresh real-price breakout.",
    },
    {
        "id": "ha_coil_m",
        "name": "Monthly HA Coil",
        "tag": "HA Coil",
        "desc": "Prior monthly impulse (+35%+ with strong green HA bars) followed by 2-6 finished tight Monthly HA indecision bars above rising 10M EMA; forming inside box or fresh real-price breakout.",
    },
    {
        "id": "ha_coil_q",
        "name": "Quarterly HA Coil",
        "tag": "HA Coil",
        "desc": "Prior quarterly impulse (+45%+ with 2+ strong green HA bars) followed by 2-4 finished tight Quarterly HA indecision bars in upper 30% of multi-year range above 10Q/4Q EMA.",
    },
    {
        "id": "darvas",
        "name": "Darvas Box",
        "tag": "Base",
        "desc": "High near 52WH holding 3+ days sets box top, higher low holding 3+ days sets floor; forming near top or fresh breakout.",
    },
    {
        "id": "vcp",
        "name": "VCP (Volatility Contraction)",
        "tag": "Stage 2",
        "desc": "Stage 2 uptrend with progressively shallower pullbacks, right-edge tightness ADR(5)/ADR(20), and volume dry-up.",
    },
    {
        "id": "cup_handle",
        "name": "Cup & Handle",
        "tag": "Base",
        "desc": "Rounded 12-42% base recovering into upper quarter, followed by a shallow handle pullback below the rim pivot.",
    },
    {
        "id": "bull_flag",
        "name": "High-Tight / Bull Flag",
        "tag": "Momentum",
        "desc": "Sharp +22%+ impulse leg followed by a tight, shallow flag holding above the rising 20D EMA.",
    },
    {
        "id": "rising_wedge",
        "name": "Rising Wedge / Coil",
        "tag": "Coil",
        "desc": "Converging higher lows and higher highs narrowing by 35%+ toward apex while holding above 20D/50D EMA.",
    },
    {
        "id": "blue_sky",
        "name": "Blue Sky (ATH Base)",
        "tag": "ATH",
        "desc": "Consolidating within 10% of All-Time High with no overhead supply, or breaking out to fresh ATH.",
    },
    {
        "id": "multi_year",
        "name": "Multi-Year Breakout",
        "tag": "Structural",
        "desc": "Testing or clearing a 1-year+ (252+ trading days) resistance ceiling after a long multi-month base.",
    },
    {
        "id": "ipo_base",
        "name": "IPO Base",
        "tag": "New Issue",
        "desc": "Young listing (< 18 months) building its first constructive post-IPO base above 20D EMA.",
    },
    {
        "id": "bonde_4pct",
        "name": "Bonde 4%+ Momentum Burst",
        "tag": "Catalyst",
        "desc": "Daily gain >= +4% with >= 1.5x 20D volume surge closing in top 35% of daily range.",
    },
]


def _px_decimals(val: float) -> int:
    """Keep 4 decimals for sub-dollar US stocks (< 1.0), 2 decimals otherwise."""
    return 4 if (math.isfinite(val) and 0 < abs(val) < 1.0) else 2


def period_rows(index: pd.DatetimeIndex, tf: str):
    key = index.to_period(PERIOD_FREQ[tf])
    a = key.asi8
    st = np.r_[0, np.nonzero(a[1:] != a[:-1])[0] + 1]
    return key, st, np.r_[st[1:], len(a)] - 1


def period_end(p, tf: str) -> date:
    end = (p.start_time + pd.Timedelta(days=4)) if tf == "W" else p.end_time.normalize()
    while end.weekday() > 4:
        end -= pd.Timedelta(days=1)
    return end.date()


def is_bar_forming(last_day_iso: str, tf: str, today: date = None) -> int:
    """Compute whether the latest W/M/Q bar is still forming as of today (instant, no DB read)."""
    if tf == "D" or not last_day_iso:
        return 0
    today = today or date.today()
    last_d = date.fromisoformat(last_day_iso)
    p = pd.Timestamp(last_day_iso).to_period(PERIOD_FREQ[tf])
    end = period_end(p, tf)
    return 1 if ((today <= end) and (last_d < end)) else 0


def resample_ohlcv(df: pd.DataFrame, tf: str, today: date):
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
    if len(close) == 0:
        return np.empty(0, dtype=np.float64)
    return pd.Series(close).ewm(span=span, adjust=False).mean().to_numpy(dtype=np.float64)


def rsi_wilder(close: np.ndarray, n: int, running=None) -> np.ndarray:
    c = np.asarray(close, dtype=np.float64)
    out = np.full(len(c) if running is None else len(running[0]), np.nan, dtype=np.float64)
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
    target = slice(n, None)
    if running is not None:
        # A partial period contributes ONE change from the previous completed
        # close. Never advance Wilder state on intervening daily observations.
        daily, codes = running
        target = codes >= n
        k = codes[target]
        delta = daily[target] - c[k-1]
        def develop(avg, changes, change):
            prior = avg[np.maximum(k-n-1, 0)]
            return np.where(k == n, (changes[:n-1].sum()+change)/n,
                            (1-1/n)*prior + change/n)
        u = develop(u, up, np.maximum(delta, 0))
        w = develop(w, dn, np.maximum(-delta, 0))
    with np.errstate(divide="ignore", invalid="ignore"):
        out[target] = np.where(w == 0.0, 100.0, np.where(u == 0.0, 0.0, 100.0 - 100.0 / (1.0 + u / w)))
    return out


def rsi_spread(close: np.ndarray) -> np.ndarray:
    return rsi_wilder(close, RSI_FAST) - rsi_wilder(close, RSI_SLOW)


def spread_signals(frame, tf):
    """Per-session sign, doubled on a zero cross. Compare to the prior timeframe bar."""
    close = frame["c"].to_numpy(dtype=np.float64)
    if tf == "D":
        current = rsi_spread(close)
        previous = np.r_[np.nan, current[:-1]]
    else:
        _, _, ends = period_rows(frame.index, tf)
        codes = np.searchsorted(ends, np.arange(len(close)))
        running = (close, codes)
        current = (rsi_wilder(close[ends], RSI_FAST, running) -
                   rsi_wilder(close[ends], RSI_SLOW, running))
        previous = np.r_[np.nan, current[ends[:-1]]][codes]
    a, b = np.round(current, 2), np.round(previous, 2)
    return np.select([(a > 0) & (b <= 0), (a < 0) & (b >= 0), a > 0, a < 0],
                     [2, -2, 1, -1], default=0).astype(np.int8)


def spread_matches(summary, spread):
    tf, condition = spread
    values = summary.get("tf", {}).get(tf, {}).get("r", [])
    if not values or values[-1] is None:
        return False
    a = values[-1]
    if condition == "positive":
        return a > 0
    if condition == "negative":
        return a < 0
    if len(values) < 2 or values[-2] is None:
        return False
    return values[-2] <= 0 < a if condition == "up" else values[-2] >= 0 > a


def rail_codes(htf_spread: np.ndarray, htf_periods, ltf_keys) -> np.ndarray:
    v = pd.Series(htf_spread, index=htf_periods).reindex(ltf_keys).to_numpy(dtype=np.float64)
    return np.where(np.isnan(v), 0, np.where(v > 0.0, 1, -1)).astype(np.int8)


def hadelta(ha):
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


def avwap_rows(df: pd.DataFrame, i0: int, limits=None) -> dict:
    av = avwap_daily(df, i0)
    nd = _px_decimals(float(df["c"].iat[-1]))
    out = {}
    for tf in ("D", "W", "M", "Q"):
        if tf == "D":
            t, val, ok = df.index, av, np.arange(len(df)) >= i0
        else:
            _, st, en = period_rows(df.index, tf)
            t, val, ok = df.index[st], av[en], en >= i0
        n = (limits or CANDLES_TF)[tf] + 1
        t, val, ok = t[-n:], val[-n:], ok[-n:]
        out[tf] = [
            [t[j].strftime("%Y-%m-%d"), round(float(val[j]), nd)]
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


# ----------------------------------------------------------------------------
# Smooth Julius de Kempenaer RRG Coordinate Pair (RS-Ratio & RS-Momentum)
# ----------------------------------------------------------------------------
def compute_jdk_rrg_series(group_close: pd.Series, bench_close: pd.Series, lookback: int = 10) -> pd.DataFrame:
    """
    StockCharts-style JdK RRG approximation (standardized 10-period calibration).
    - Relative Strength: RS = 100 * (Asset / Benchmark)
    - JdK RS-Ratio: double-smoothed RS trend, rolling Z-normalized around 100 (trend of RS).
    - JdK RS-Momentum: smoothed multi-bar ROC of RS-Ratio, Z-normalized around 100 (velocity of RS-Ratio).
    Returns DataFrame with columns ['x', 'y', 'c'] (RS-Ratio, RS-Momentum, asset close) for tail % change.
    """
    aligned = pd.DataFrame({"g": group_close, "b": bench_close}).dropna()
    if len(aligned) < max(30, lookback * 2 + 8):
        return pd.DataFrame(columns=["x", "y", "c"])

    rs = 100.0 * (aligned["g"] / aligned["b"])

    # Step 1: RS-Ratio (smoothed relative trend normalized around 100)
    rs_trend = rs.ewm(span=lookback, adjust=False).mean()
    r_mean = rs_trend.rolling(lookback, min_periods=lookback).mean()
    r_std = rs_trend.rolling(lookback, min_periods=lookback).std(ddof=0).replace(0.0, np.nan)
    raw_ratio = 100.0 + 1.5 * ((rs_trend - r_mean) / r_std).clip(-4.5, 4.5)
    sm_span = max(3, int(round(lookback * 0.35)))
    rs_ratio = raw_ratio.ewm(span=sm_span, adjust=False).mean()

    # Step 2: RS-Momentum (smoothed velocity of RS-Ratio normalized around 100)
    roc_step = max(2, int(round(lookback * 0.3)))
    roc = (rs_ratio / rs_ratio.shift(roc_step) - 1.0) * 100.0
    roc_sm = roc.ewm(span=max(3, int(round(lookback * 0.4))), adjust=False).mean()
    m_mean = roc_sm.rolling(lookback, min_periods=lookback).mean()
    m_std = roc_sm.rolling(lookback, min_periods=lookback).std(ddof=0).replace(0.0, np.nan)
    raw_mom = 100.0 + 1.5 * ((roc_sm - m_mean) / m_std).clip(-4.5, 4.5)
    rs_mom = raw_mom.ewm(span=sm_span, adjust=False).mean()

    return pd.DataFrame({"x": rs_ratio, "y": rs_mom, "c": aligned["g"]}).dropna()


# ----------------------------------------------------------------------------
# Swing Trading Setup & Pattern Detectors (Forming, Fresh Breakout, Climbing)
# ----------------------------------------------------------------------------
def _classify_stage(c_arr: np.ndarray, pivot: float, ema50_last: float):
    if pivot <= 0 or len(c_arr) < 10:
        return None
    last_c = float(c_arr[-1])
    if last_c <= pivot:
        dist = (last_c / pivot - 1.0) * 100.0
        if dist >= -18.0:
            return ("forming", 0)
        return None
    if math.isfinite(ema50_last) and last_c < ema50_last:
        return None
    if last_c < pivot * 0.95:
        return None
    look = min(30, len(c_arr) - 1)
    bars_since = None
    for k in range(1, look + 1):
        if c_arr[-1 - k] <= pivot:
            bars_since = k
            break
    if bars_since is None:
        return None
    if bars_since <= 5:
        return ("breakout", bars_since)
    if bars_since <= 25:
        return ("climbing", bars_since)
    return None



HA_COIL_CFG = {
    "W": {
        "id": "ha_coil_w",
        "min_bars": 16,
        "min_pause": 3,
        "max_pause": 9,
        "min_imp": 2,
        "max_imp": 6,
        "min_run_pct": 22.0,
        "big_bar_pct": 20.0,
        "max_box_depth": 22.0,
        "max_retrace": 0.40,
        "ema10_floor": 0.97,
        "form_dist": -12.0,
        "bo_days": 5,
        "bo_max_ext": 12.0,
        "cl_days": 25,
        "cl_max_ext": 25.0,
    },
    "M": {
        "id": "ha_coil_m",
        "min_bars": 12,
        "min_pause": 2,
        "max_pause": 6,
        "min_imp": 2,
        "max_imp": 5,
        "min_run_pct": 35.0,
        "big_bar_pct": 30.0,
        "max_box_depth": 30.0,
        "max_retrace": 0.42,
        "ema10_floor": 0.96,
        "form_dist": -18.0,
        "bo_days": 15,
        "bo_max_ext": 18.0,
        "cl_days": 45,
        "cl_max_ext": 35.0,
    },
    "Q": {
        "id": "ha_coil_q",
        "min_bars": 8,
        "min_pause": 2,
        "max_pause": 4,
        "min_imp": 2,
        "max_imp": 4,
        "min_run_pct": 45.0,
        "big_bar_pct": 35.0,
        "max_box_depth": 35.0,
        "max_retrace": 0.45,
        "ema10_floor": 0.95,
        "form_dist": -22.0,
        "bo_days": 20,
        "bo_max_ext": 20.0,
        "cl_days": 60,
        "cl_max_ext": 45.0,
    },
}


def _classify_coil_stage(
    c_daily: np.ndarray,
    piv: float,
    box_lo: float,
    form_dist: float,
    bo_days: int,
    bo_max_ext: float,
    cl_days: int,
    cl_max_ext: float,
    allow_forming: bool = True,
):
    if piv <= 0 or len(c_daily) < 10:
        return None
    last_c = float(c_daily[-1])
    dist = (last_c / piv - 1.0) * 100.0
    if last_c <= piv:
        if not allow_forming:
            return None
        if dist >= form_dist and last_c >= box_lo * 0.99:
            return ("forming", 0)
        return None
    look = min(cl_days + 5, len(c_daily) - 1)
    bars_since = None
    for k in range(1, look + 1):
        if c_daily[-1 - k] <= piv:
            bars_since = k
            break
    if bars_since is None:
        return None
    if bars_since <= bo_days and dist <= bo_max_ext:
        return ("breakout", bars_since)
    if bars_since <= cl_days and dist <= cl_max_ext:
        return ("climbing", bars_since)
    return None


def _detect_ha_coil(
    tf: str,
    fr: pd.DataFrame,
    forming: bool,
    ha: tuple,
    ema_tf: dict,
    rsi_sp_tf: np.ndarray,
    c_daily: np.ndarray,
    hi_252: float,
    last_d: str,
    nd: int,
):
    """
    Detect Higher-Timeframe Heiken Ashi Indecision Consolidation (HA Coil) on W, M, or Q.
    - Completed bars only for the HA indecision cluster (forming bar never inflates pause count).
    - Heiken Ashi values evaluate impulse & tight indecision structure; real OHLC prices evaluate
      EMAs, box boundaries, and breakout stage.
    """
    cfg = HA_COIL_CFG[tf]
    nf = len(fr)
    if nf < cfg["min_bars"]:
        return None

    fin_n = nf - 1 if forming else nf
    if fin_n < (cfg["min_pause"] + cfg["min_imp"] + 1):
        return None

    fh = fr["h"].to_numpy(dtype=np.float64)
    fl = fr["l"].to_numpy(dtype=np.float64)
    fc = fr["c"].to_numpy(dtype=np.float64)
    ha_o, ha_h, ha_l, ha_c = ha
    last_c = float(c_daily[-1])

    # Gate 1: Real-close trend context
    e10 = ema_tf.get(10)
    e20 = ema_tf.get(20)
    if tf == "W":
        if e10 is None or len(e10) != nf:
            return None
        e30 = ema_array(fc, 30) if nf >= 30 else (e20 if e20 is not None else e10)
        e10_now, e30_now = float(e10[-1]), float(e30[-1])
        if not (math.isfinite(e10_now) and math.isfinite(e30_now)):
            return None
        if not (last_c >= e10_now * 0.98 and last_c > e30_now and e10_now >= e30_now):
            return None
        if hi_252 > 0 and last_c < hi_252 * 0.75:
            return None
        ema_ref = e10
    elif tf == "M":
        if e10 is None or len(e10) != nf:
            return None
        e10_now = float(e10[-1])
        if not math.isfinite(e10_now) or not (last_c > e10_now):
            return None
        e10_rising = (nf >= 4 and math.isfinite(e10[-4]) and e10_now >= float(e10[-4]))
        e10_gt_20 = (e20 is not None and len(e20) == nf and math.isfinite(e20[-1]) and e10_now > float(e20[-1]))
        if not (e10_rising or e10_gt_20):
            return None
        if hi_252 > 0 and last_c < hi_252 * 0.75:
            return None
        ema_ref = e10
    else:  # Q
        ema_ref = e10 if (e10 is not None and len(e10) == nf and nf >= 10) else ema_array(fc, 4)
        q_ema_now = float(ema_ref[-1])
        if not math.isfinite(q_ema_now) or not (last_c > q_ema_now):
            return None
        my_lo_idx = max(0, nf - 20)
        my_hi = float(np.max(fh[my_lo_idx:]))
        my_lo = float(np.min(fl[my_lo_idx:]))
        if my_hi <= my_lo or ((last_c - my_lo) / (my_hi - my_lo) < 0.70):
            return None

    # Candidate pause end indices:
    #   fin_n - 1 : pause ends on last completed bar (eligible for Forming, Breakout, Climbing)
    #   fin_n - 2 : pause ended 1 completed bar ago and fin_n - 1 was the breakout bar (Breakout / Climbing only)
    cand_ends = [(fin_n - 1, True)]
    if fin_n - 2 >= (cfg["min_pause"] + cfg["min_imp"]):
        cand_ends.append((fin_n - 2, False))

    for p_end, allow_forming in cand_ends:
        # Prefer the longest valid pause cluster L so the full consolidation box is captured
        for L in range(cfg["max_pause"], cfg["min_pause"] - 1, -1):
            p_start = p_end - L + 1
            if p_start < cfg["min_imp"] + 1:
                continue

            # Gate 4 (fast pre-check): real-price box containment & stage
            box_hi = float(np.max(fh[p_start : p_end + 1]))
            box_lo = float(np.min(fl[p_start : p_end + 1]))
            if box_hi <= 0 or box_lo <= 0:
                continue
            box_depth = (box_hi - box_lo) / box_hi * 100.0
            if not (1.0 <= box_depth <= cfg["max_box_depth"]):
                continue

            # Every pause bar's real close must respect the EMA floor
            ema_ok = True
            for j in range(p_start, p_end + 1):
                ej = float(ema_ref[j])
                if math.isfinite(ej) and fc[j] < ej * cfg["ema10_floor"]:
                    ema_ok = False
                    break
            if not ema_ok:
                continue

            stg = _classify_coil_stage(
                c_daily=c_daily,
                piv=box_hi,
                box_lo=box_lo,
                form_dist=cfg["form_dist"],
                bo_days=cfg["bo_days"],
                bo_max_ext=cfg["bo_max_ext"],
                cl_days=cfg["cl_days"],
                cl_max_ext=cfg["cl_max_ext"],
                allow_forming=allow_forming,
            )
            if stg is None:
                continue

            # Gate 2: Find a valid prior impulse leg ending at p_start - 1
            best_imp = None
            max_m = min(cfg["max_imp"], p_start)
            for m_imp in range(cfg["min_imp"], max_m + 1):
                imp_start = p_start - m_imp
                imp_base = min(float(fl[imp_start]), float(fc[imp_start - 1])) if imp_start > 0 else float(fl[imp_start])
                imp_peak = float(np.max(fh[imp_start : p_start]))
                if imp_base <= 0 or imp_peak <= imp_base:
                    continue
                run_pct = (imp_peak / imp_base - 1.0) * 100.0
                if run_pct < cfg["min_run_pct"]:
                    continue
                # Ensure impulse finished cleanly upward (not a spike-and-crash)
                if fc[p_start - 1] < imp_base * (1.0 + cfg["min_run_pct"] * 0.5 / 100.0):
                    continue
                # Box ceiling should hold near top of impulse and give back <= max_retrace
                if box_hi < imp_peak * 0.90:
                    continue
                retrace = (imp_peak - box_lo) / (imp_peak - imp_base)
                if retrace > cfg["max_retrace"]:
                    continue

                strong_green = 0
                green_cnt = 0
                has_big_bar = False
                green_bodies = []
                imp_ranges = []
                for j in range(imp_start, p_start):
                    hr = float(ha_h[j] - ha_l[j])
                    hb = float(ha_c[j] - ha_o[j])
                    if hr <= 0:
                        continue
                    imp_ranges.append(hr)
                    if hb > 0:
                        green_cnt += 1
                        green_bodies.append(hb)
                        lo_wick = float(min(ha_o[j], ha_c[j]) - ha_l[j])
                        if (hb / hr) >= 0.45 and (lo_wick / hr) <= 0.15:
                            strong_green += 1
                        if j > 0 and fc[j - 1] > 0 and ((fc[j] / fc[j - 1] - 1.0) * 100.0) >= cfg["big_bar_pct"]:
                            has_big_bar = True

                if tf == "M":
                    imp_ha_ok = (strong_green >= 2) or (has_big_bar and green_cnt >= 2 and strong_green >= 1)
                else:
                    imp_ha_ok = (strong_green >= 2)
                if not imp_ha_ok or not green_bodies:
                    continue

                avg_imp_body = float(np.mean(green_bodies))
                avg_imp_rng = float(np.mean(imp_ranges)) if imp_ranges else 0.0
                if best_imp is None or run_pct > best_imp[0]:
                    best_imp = (run_pct, avg_imp_body, avg_imp_rng)

            if best_imp is None:
                continue

            run_pct, avg_imp_body, avg_imp_rng = best_imp

            # Gate 3: Every finished bar in [p_start .. p_end] must be a tight HA indecision bar
            pause_ok = True
            has_indecision_core = False
            for j in range(p_start, p_end + 1):
                hr = float(ha_h[j] - ha_l[j])
                hb_signed = float(ha_c[j] - ha_o[j])
                hb_abs = abs(hb_signed)
                br = (hb_abs / hr) if hr > 0 else 0.0

                is_small_body = (br <= 0.42)
                is_shrunk_body = (avg_imp_body > 0) and (hb_abs <= 0.45 * avg_imp_body)
                is_ha_ib = (j > 0) and (ha_h[j] <= ha_h[j - 1]) and (ha_l[j] >= ha_l[j - 1])

                if not (is_small_body or is_shrunk_body or is_ha_ib):
                    pause_ok = False
                    break

                # No waterfall selling guard on red HA bars
                if hb_signed < 0:
                    if not (br <= 0.40 or is_ha_ib):
                        pause_ok = False
                        break
                    up_wick_ratio = float(ha_h[j] - ha_o[j]) / hr if hr > 0 else 0.0
                    if up_wick_ratio <= 0.05 and br > 0.35:
                        pause_ok = False
                        break

                if is_small_body or is_ha_ib or (avg_imp_rng > 0 and hr <= 0.65 * avg_imp_rng):
                    has_indecision_core = True

            if not (pause_ok and has_indecision_core):
                continue

            # Valid HA Coil match! Build compact note + BananaPatterns-style box geometry
            rsi_val = float(rsi_sp_tf[-1]) if (rsi_sp_tf is not None and len(rsi_sp_tf)) else np.nan
            rsi_tag = "RSI+" if (math.isfinite(rsi_val) and rsi_val > 0) else ("RSI-" if math.isfinite(rsi_val) else "")
            note_parts = ["%d%s coil" % (L, tf), "Box %.1f%%" % box_depth, "Run +%.0f%%" % run_pct]
            if rsi_tag:
                note_parts.append(rsi_tag)

            t1_s = fr.index[p_start].strftime("%Y-%m-%d")
            return {
                "stage": stg[0],
                "pivot": round(box_hi, nd),
                "dist": round((last_c / box_hi - 1.0) * 100.0, 2),
                "anchor_d": None,
                "avwap": None,
                "note": " | ".join(note_parts),
                "geom": {
                    "kind": "box",
                    "t1": t1_s,
                    "t2": last_d,
                    "hi": round(box_hi, nd),
                    "lo": round(box_lo, nd),
                    "lbl": "%d%s HA Coil %.0f%%" % (L, tf, box_depth),
                },
            }

    return None

def weekly_swing_high(highs):
    """Rising Cup reference week only. No setup or stage is implied."""
    if len(highs) < 14:
        return None
    start = max(0, len(highs) - 24)
    return start + int(np.argmax(highs[start:-2]))


def detect_setups(
    df: pd.DataFrame,
    w_df: pd.DataFrame,
    ema_d: dict,
    ema_w: dict,
    ad_20: float,
    tight_ratio: float,
    ath: float,
    res: dict = None,
    ha_by_tf: dict = None,
    ema_by_tf: dict = None,
    sp_by_tf: dict = None,
) -> dict:
    """
    Detect all 13 swing setups and emit minimal geometric coordinates (`geom`) for
    BananaPatterns-style light chart highlights (zero clutter, mapped cleanly to D/W/M/Q).
    """
    out = {}
    n = len(df)
    if n < 25:
        return out

    h = df["h"].to_numpy(dtype=np.float64)
    l = df["l"].to_numpy(dtype=np.float64)
    c = df["c"].to_numpy(dtype=np.float64)
    v = df["v"].to_numpy(dtype=np.float64)
    def date_at(k):
        return df.index[k].date().isoformat()

    last_c = float(c[-1])
    last_d = date_at(-1)
    nd = _px_decimals(last_c)
    e20 = float(ema_d[20][-1]) if len(ema_d[20]) else np.nan
    e50 = float(ema_d[50][-1]) if len(ema_d[50]) else np.nan
    e200 = float(ema_d[200][-1]) if len(ema_d[200]) else np.nan

    # 1. Parth's Signature Setup: Weekly Rising Cup + >10W EMA + Swing-High AVWAP
    nw = len(w_df)
    if nw >= 14 and len(ema_w[10]) == nw:
        wc = w_df["c"].to_numpy(dtype=np.float64)
        wh = w_df["h"].to_numpy(dtype=np.float64)
        wl = w_df["l"].to_numpy(dtype=np.float64)
        we10 = float(ema_w[10][-1])
        we30 = float(ema_array(wc, 30)[-1]) if nw >= 30 else we10
        prior_ok = (wc[-1] > we10) and (wc[-1] > we30 * 0.98)
        if prior_ok:
            pk_w_idx = weekly_swing_high(wh)
            if pk_w_idx is not None:
                piv = float(wh[pk_w_idx])
                tr_slice = wc[pk_w_idx + 1:nw - 1]
                if len(tr_slice) >= 2:
                    tr_rel = int(np.argmin(tr_slice))
                    tr_w_idx = pk_w_idx + 1 + tr_rel
                    tr_min = float(tr_slice[tr_rel])
                    tr_lo = float(wl[tr_w_idx])
                    depth = (piv - tr_min) / piv * 100.0 if piv > 0 else 0.0
                    pb_weeks = int(np.sum(tr_slice < wc[pk_w_idx]))
                    had_pullback = (pb_weeks >= 2) and (tr_min < wc[pk_w_idx] * 0.96)

                    # 3 valid weekly turn/consolidation branches (OR logic)
                    branch_a = (wc[-1] > wc[-2]) and (wc[-2] > wc[-3])
                    branch_b = (wc[-1] > wc[-2]) and (not branch_a)
                    inside_w = (wh[-1] <= wh[-2]) and (wl[-1] >= wl[-2])
                    tight_pause = (wc[-1] >= wc[-2] * 0.985)
                    branch_c = (not (wc[-1] > wc[-2])) and (wc[-2] > wc[-3]) and (inside_w or tight_pause)

                    if had_pullback and 5.0 <= depth <= 40.0 and (branch_a or branch_b or branch_c):
                        pk_w_start = w_df.index[pk_w_idx]
                        pk_w_end = pk_w_start.to_period("W-SUN").end_time
                        d_idxs = np.nonzero((df.index >= pk_w_start) & (df.index <= pk_w_end))[0]
                        if len(d_idxs):
                            i0 = int(d_idxs[np.argmax(h[d_idxs])])
                            av_arr = avwap_daily(df, i0)
                            av_now = float(av_arr[-1]) if math.isfinite(av_arr[-1]) else np.nan
                            anchor_d = date_at(i0)
                            tr_d = w_df.index[tr_w_idx].strftime("%Y-%m-%d")
                            av_floor = 0.99 if branch_c else 0.97
                            if math.isfinite(av_now) and av_now > 0 and (last_c >= av_now * av_floor):
                                stg = _classify_stage(c, piv, e50)
                                if stg is not None:
                                    av_dist = (last_c / av_now - 1.0) * 100.0
                                    if branch_c:
                                        note_txt = "AVWAP %+.1f%% | IB" % av_dist
                                    elif branch_b:
                                        note_txt = "AVWAP %+.1f%% | 1W" % av_dist
                                    else:
                                        note_txt = "AVWAP %+.1f%%" % av_dist
                                    out["rising_cup"] = {
                                        "stage": stg[0],
                                        "pivot": round(piv, nd),
                                        "dist": round((last_c / piv - 1.0) * 100.0, 2),
                                        "anchor_d": anchor_d,
                                        "avwap": round(av_now, nd),
                                        "note": note_txt,
                                        "geom": {
                                            "kind": "rising_cup",
                                            "t1": anchor_d,
                                            "t_tr": tr_d,
                                            "t2": last_d,
                                            "piv": round(piv, nd),
                                            "lo": round(tr_lo, nd),
                                            "lbl": "Cup %.0f%%" % depth,
                                        },
                                    }

    # 2. IPO Base (< 375 trading days ~ 18 months)
    if 25 <= n <= 375 and math.isfinite(e20) and last_c > e20:
        b_start = max(0, n - 90)
        piv = float(np.max(h[:-1]))
        lo_base = float(np.min(l[b_start:]))
        depth = (piv - lo_base) / piv * 100.0 if piv > 0 else 100.0
        if depth <= 38.0:
            stg = _classify_stage(c, piv, e20)
            if stg is not None:
                out["ipo_base"] = {
                    "stage": stg[0],
                    "pivot": round(piv, nd),
                    "dist": round((last_c / piv - 1.0) * 100.0, 2),
                    "anchor_d": None,
                    "avwap": None,
                    "note": "%d bars | depth %.1f%%" % (n, depth),
                    "geom": {
                        "kind": "box",
                        "t1": date_at(b_start),
                        "t2": last_d,
                        "hi": round(piv, nd),
                        "lo": round(lo_base, nd),
                        "lbl": "IPO Base %.0f%%" % depth,
                    },
                }

    if n < 120:
        return out

    hi_252 = float(np.max(h[-HI_LEN:])) if n >= HI_LEN else float(np.max(h))

    # 3. Darvas Box
    if last_c > e50:
        win_start = n - 45
        win_h = h[win_start:]
        win_l = l[win_start:]
        for offset in range(3, len(win_h) - 3):
            cand_top = float(win_h[offset])
            if cand_top < hi_252 * 0.90:
                continue
            if np.max(win_h[offset + 1:]) <= cand_top * 1.002:
                sub_l = win_l[offset:]
                if len(sub_l) >= 4:
                    box_bot = float(np.min(sub_l))
                    box_ht = (cand_top - box_bot) / cand_top * 100.0
                    if 2.5 <= box_ht <= 18.0 and last_c >= box_bot * 0.99:
                        stg = _classify_stage(c, cand_top, e50)
                        if stg is not None:
                            out["darvas"] = {
                                "stage": stg[0],
                                "pivot": round(cand_top, nd),
                                "dist": round((last_c / cand_top - 1.0) * 100.0, 2),
                                "anchor_d": None,
                                "avwap": None,
                                "note": "Box %.1f%% (floor %.*f)" % (box_ht, nd, box_bot),
                                "geom": {
                                    "kind": "box",
                                    "t1": date_at(win_start + offset),
                                    "t2": last_d,
                                    "hi": round(cand_top, nd),
                                    "lo": round(box_bot, nd),
                                    "lbl": "Darvas %.1f%%" % box_ht,
                                },
                            }
                            break

    # 4. VCP (Volatility Contraction Pattern)
    if (
        math.isfinite(e50)
        and math.isfinite(e200)
        and last_c > e50 > e200
        and last_c >= hi_252 * 0.78
        and (math.isnan(tight_ratio) or tight_ratio <= 0.75)
    ):
        i1_a, i1_b = n - 55, n - 28
        i2_a, i2_b = n - 28, n - 10
        i3_a, i3_b = n - 10, n
        s1_hi, s1_lo = float(np.max(h[i1_a:i1_b])), float(np.min(l[i1_a:i1_b]))
        s2_hi, s2_lo = float(np.max(h[i2_a:i2_b])), float(np.min(l[i2_a:i2_b]))
        s3_hi, s3_lo = float(np.max(h[i3_a:i3_b])), float(np.min(l[i3_a:i3_b]))
        d1 = (s1_hi - s1_lo) / s1_hi * 100.0 if s1_hi > 0 else 99
        d2 = (s2_hi - s2_lo) / s2_hi * 100.0 if s2_hi > 0 else 99
        d3 = (s3_hi - s3_lo) / s3_hi * 100.0 if s3_hi > 0 else 99
        if d1 > d2 and d3 <= 11.0 and s2_lo >= s1_lo * 0.98 and s3_lo >= s2_lo * 0.98:
            piv = max(s1_hi, s2_hi, float(np.max(h[i3_a:n - 1])))
            stg = _classify_stage(c, piv, e50)
            if stg is not None:
                t_pk = date_at(i1_a + int(np.argmax(h[i1_a:i2_b])))
                t_l1 = date_at(i1_a + int(np.argmin(l[i1_a:i1_b])))
                t_l2 = date_at(i2_a + int(np.argmin(l[i2_a:i2_b])))
                t_l3 = date_at(i3_a + int(np.argmin(l[i3_a:i3_b])))
                out["vcp"] = {
                    "stage": stg[0],
                    "pivot": round(piv, nd),
                    "dist": round((last_c / piv - 1.0) * 100.0, 2),
                    "anchor_d": None,
                    "avwap": None,
                    "note": "%.0f%% -> %.0f%% -> %.1f%%" % (d1, d2, d3),
                    "geom": {
                        "kind": "vcp",
                        "t1": t_pk,
                        "t2": last_d,
                        "piv": round(piv, nd),
                        "lows": [
                            [t_l1, round(s1_lo, nd)],
                            [t_l2, round(s2_lo, nd)],
                            [t_l3, round(s3_lo, nd)],
                        ],
                        "lbl": "VCP %.0f/%.0f/%.0f%%" % (d1, d2, d3),
                    },
                }

    # 5. Cup & Handle
    if n >= 130 and last_c > e50:
        c_start = n - 130
        c_end = n - 12
        cup_h = h[c_start:c_end]
        cup_l = l[c_start:c_end]
        lr_idx = c_start + int(np.argmax(cup_h[:35]))
        ml_idx = c_start + 25 + int(np.argmin(cup_l[25:-20]))
        rr_idx = c_end - 25 + int(np.argmax(cup_h[-25:]))
        left_rim = float(h[lr_idx])
        mid_lo = float(l[ml_idx])
        right_rim = float(h[rr_idx])
        depth = (left_rim - mid_lo) / left_rim * 100.0 if left_rim > 0 else 0.0
        hdl_lo = float(np.min(l[c_end:]))
        hdl_depth = (right_rim - hdl_lo) / right_rim * 100.0 if right_rim > 0 else 99.0
        if 12.0 <= depth <= 42.0 and right_rim >= left_rim * 0.90 and 2.0 <= hdl_depth <= 14.0:
            piv = right_rim
            stg = _classify_stage(c, piv, e50)
            if stg is not None:
                out["cup_handle"] = {
                    "stage": stg[0],
                    "pivot": round(piv, nd),
                    "dist": round((last_c / piv - 1.0) * 100.0, 2),
                    "anchor_d": None,
                    "avwap": None,
                    "note": "Cup %.0f%% | Hdl %.1f%%" % (depth, hdl_depth),
                    "geom": {
                        "kind": "cup_handle",
                        "t_l": date_at(lr_idx),
                        "p_l": round(left_rim, nd),
                        "t_m": date_at(ml_idx),
                        "p_m": round(mid_lo, nd),
                        "t_r": date_at(rr_idx),
                        "p_r": round(right_rim, nd),
                        "t_he": last_d,
                        "h_lo": round(hdl_lo, nd),
                        "lbl": "C&H %.0f%% / %.0f%%" % (depth, hdl_depth),
                    },
                }

    # 6. High-Tight / Bull Flag
    if n >= 45 and last_c > e20:
        p_start = n - 45
        f_start = n - 18
        pole_lo_idx = p_start + int(np.argmin(l[p_start:n - 14]))
        pole_hi_idx = f_start + int(np.argmax(h[f_start:n - 1]))
        surge_lo = float(l[pole_lo_idx])
        flag_hi = float(h[pole_hi_idx])
        flag_lo = float(np.min(l[n - 14:]))
        surge_pct = (flag_hi / surge_lo - 1.0) * 100.0 if surge_lo > 0 else 0.0
        flag_pct = (flag_hi - flag_lo) / flag_hi * 100.0 if flag_hi > 0 else 99.0
        if surge_pct >= 22.0 and flag_pct <= 15.0:
            stg = _classify_stage(c, flag_hi, e20)
            if stg is not None:
                out["bull_flag"] = {
                    "stage": stg[0],
                    "pivot": round(flag_hi, nd),
                    "dist": round((last_c / flag_hi - 1.0) * 100.0, 2),
                    "anchor_d": None,
                    "avwap": None,
                    "note": "Pole +%.0f%% | Flag -%.1f%%" % (surge_pct, flag_pct),
                    "geom": {
                        "kind": "flag",
                        "t_p1": date_at(pole_lo_idx),
                        "p1": round(surge_lo, nd),
                        "t_p2": date_at(pole_hi_idx),
                        "p2": round(flag_hi, nd),
                        "t_f2": last_d,
                        "f_lo": round(flag_lo, nd),
                        "lbl": "Flag +%.0f%% / -%.1f%%" % (surge_pct, flag_pct),
                    },
                }

    # 7. Rising Wedge / Converging Coil
    if n >= 40 and last_c > e50:
        w1_a, w1_b = n - 30, n - 15
        w2_a, w2_b = n - 15, n
        hi1_idx = w1_a + int(np.argmax(h[w1_a:w1_b]))
        lo1_idx = w1_a + int(np.argmin(l[w1_a:w1_b]))
        hi2_idx = w2_a + int(np.argmax(h[w2_a:w2_b - 1]))
        lo2_idx = w2_a + int(np.argmin(l[w2_a:w2_b]))
        hi_1, lo_1 = float(h[hi1_idx]), float(l[lo1_idx])
        hi_2, lo_2 = float(h[hi2_idx]), float(l[lo2_idx])
        w1_r = hi_1 - lo_1
        w2_r = float(np.max(h[w2_a:w2_b])) - lo_2
        if w1_r > 0 and (w2_r / w1_r) <= 0.65 and lo_2 > lo_1 and hi_2 >= hi_1 * 0.99:
            piv = hi_2
            stg = _classify_stage(c, piv, e50)
            if stg is not None:
                out["rising_wedge"] = {
                    "stage": stg[0],
                    "pivot": round(piv, nd),
                    "dist": round((last_c / piv - 1.0) * 100.0, 2),
                    "anchor_d": None,
                    "avwap": None,
                    "note": "Coil -%.0f%% range" % ((1.0 - w2_r / w1_r) * 100.0),
                    "geom": {
                        "kind": "wedge",
                        "t_u1": date_at(hi1_idx),
                        "u1": round(hi_1, nd),
                        "t_u2": date_at(hi2_idx),
                        "u2": round(hi_2, nd),
                        "t_l1": date_at(lo1_idx),
                        "l1": round(lo_1, nd),
                        "t_l2": date_at(lo2_idx),
                        "l2": round(lo_2, nd),
                        "t_end": last_d,
                        "lbl": "Wedge -%.0f%%" % ((1.0 - w2_r / w1_r) * 100.0),
                    },
                }

    # 8. Blue Sky (ATH Base)
    if ath > 0 and last_c >= ath * 0.90 and last_c > e20:
        old_ath = float(np.max(h[:-1]))
        stg = _classify_stage(c, old_ath, e20)
        if stg is not None:
            b_start = max(0, n - 40)
            b_lo = float(np.min(l[b_start:]))
            out["blue_sky"] = {
                "stage": stg[0],
                "pivot": round(old_ath, nd),
                "dist": round((last_c / old_ath - 1.0) * 100.0, 2),
                "anchor_d": None,
                "avwap": None,
                "note": "ATH %.*f" % (nd, ath),
                "geom": {
                    "kind": "box",
                    "t1": date_at(b_start),
                    "t2": last_d,
                    "hi": round(old_ath, nd),
                    "lo": round(b_lo, nd),
                    "lbl": "Blue Sky ATH",
                },
            }

    # 9. Multi-Year Breakout
    if n >= 300 and last_c > e50:
        lb_start = max(0, n - 500)
        pk_idx = lb_start + int(np.argmax(h[lb_start:n - 20]))
        prior_2y = float(h[pk_idx])
        recent_mid = float(np.max(h[n - 180:n - 20]))
        if prior_2y > recent_mid * 1.03:
            stg = _classify_stage(c, prior_2y, e50)
            if stg is not None:
                b_lo = float(np.min(l[n - 45:]))
                out["multi_year"] = {
                    "stage": stg[0],
                    "pivot": round(prior_2y, nd),
                    "dist": round((last_c / prior_2y - 1.0) * 100.0, 2),
                    "anchor_d": None,
                    "avwap": None,
                    "note": "Multi-yr %.*f" % (nd, prior_2y),
                    "geom": {
                        "kind": "ceiling",
                        "t1": date_at(pk_idx),
                        "t2": last_d,
                        "hi": round(prior_2y, nd),
                        "lo": round(b_lo, nd),
                        "lbl": "Multi-Yr %.*f" % (nd, prior_2y),
                    },
                }

    # 10. Pradeep Bonde 4%+ Momentum Burst
    if n >= 25:
        v_sma20 = float(np.mean(v[-21:-1]))
        for shift in (0, 1):
            idx = n - 1 - shift
            chg_bar = (c[idx] / c[idx - 1] - 1.0) * 100.0 if c[idx - 1] > 0 else 0.0
            rng_bar = h[idx] - l[idx]
            close_pos = (c[idx] - l[idx]) / rng_bar if rng_bar > 0 else 0.0
            vol_mult = v[idx] / v_sma20 if v_sma20 > 0 else 0.0
            if chg_bar >= 4.0 and vol_mult >= 1.5 and close_pos >= 0.65 and last_c >= l[idx]:
                out["bonde_4pct"] = {
                    "stage": "breakout" if shift == 0 else "climbing",
                    "pivot": round(float(l[idx]), nd),
                    "dist": round(chg_bar, 2),
                    "anchor_d": date_at(idx),
                    "avwap": None,
                    "note": "+%.1f%% on %.1fx vol" % (chg_bar, vol_mult),
                    "geom": {
                        "kind": "burst",
                        "t_bar": date_at(idx),
                        "t2": last_d,
                        "hi": round(float(h[idx]), nd),
                        "lo": round(float(l[idx]), nd),
                        "lbl": "4%%+ (%.1fx)" % vol_mult,
                    },
                }
                break

    # 11-13. Higher-Timeframe Heiken Ashi Consolidation Coils (Weekly, Monthly, Quarterly)
    if res is not None and ha_by_tf is not None and ema_by_tf is not None:
        hi_252_coil = float(np.max(h[-HI_LEN:])) if n >= HI_LEN else float(np.max(h))
        for c_tf in ("W", "M", "Q"):
            if c_tf in res and c_tf in ha_by_tf and c_tf in ema_by_tf:
                fr_tf, is_form_tf = res[c_tf][0], bool(res[c_tf][1])
                coil_hit = _detect_ha_coil(
                    tf=c_tf,
                    fr=fr_tf,
                    forming=is_form_tf,
                    ha=ha_by_tf[c_tf],
                    ema_tf=ema_by_tf[c_tf],
                    rsi_sp_tf=(sp_by_tf or {}).get(c_tf),
                    c_daily=c,
                    hi_252=hi_252_coil,
                    last_d=last_d,
                    nd=nd,
                )
                if coil_hit is not None:
                    out[HA_COIL_CFG[c_tf]["id"]] = coil_hit

    return out


# ----------------------------------------------------------------------------
# Master Single-Symbol Computation
# ----------------------------------------------------------------------------
def weighted_rs(closes, end):
    """Weighted trailing returns, shared by cached summaries and historical ranks."""
    if end < 63:
        return None
    last = float(closes[end])
    returns = [last / float(closes[end - lag]) - 1 for lag in (63, 126, 189, 252) if end >= lag]
    returns.extend([returns[-1]] * (4 - len(returns)))
    a, b, c, d = returns
    return round(.40*a + .20*b + .20*c + .20*d, 5)


def rs_ranks(scores):
    """Map eligible scores to 1–99. Equal scores share the midpoint of their ranks."""
    items = sorted((score, tv) for tv, score in scores.items() if score is not None)
    n = len(items)
    ranks = {}
    if n < 2:
        return ranks
    i = 0
    while i < n:
        j = i + 1
        while j < n and items[j][0] == items[i][0]:
            j += 1
        rank = round(1 + 49 * (i + j - 1) / (n - 1))
        for k in range(i, j):
            ranks[items[k][1]] = rank
        i = j
    return ranks


def compute_symbol(df: pd.DataFrame, tv: str, yf_sym: str, today: date, av_anchors=None, idx_meta=None, need_chart: bool = True, cached_setups=None, limits=None):
    ex, name = tv.split(":", 1)
    c_daily = df["c"].to_numpy(dtype=np.float64)
    h_daily = df["h"].to_numpy(dtype=np.float64)
    l_daily = df["l"].to_numpy(dtype=np.float64)
    n_d = len(c_daily)

    nd = _px_decimals(float(c_daily[-1]))
    last_close = round(float(c_daily[-1]), nd)
    chg = round(float((c_daily[-1] / c_daily[-2] - 1.0) * 100.0), 2) if n_d > 1 else None
    h52 = float(h_daily[-HI_LEN:].max())
    l52 = float(l_daily[-HI_LEN:].min())
    pct_52wh = round((float(c_daily[-1]) / h52 - 1.0) * 100.0, 2)
    perf = [round((float(c_daily[-1]) / float(c_daily[-1 - n]) - 1.0) * 100.0, 2) if n_d > n else None for n in PERF_LAGS]
    ath = float(h_daily.max())
    dath = round((float(c_daily[-1]) / ath - 1.0) * 100.0, 2)
    last_day = df.index[-1].strftime("%Y-%m-%d")

    rs_raw = weighted_rs(c_daily, n_d - 1)
    rs_raw_prev = weighted_rs(c_daily, n_d - 22)
    rs3m_raw = round(float(c_daily[-1] / c_daily[-64] - 1.0), 5) if n_d > 63 else None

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
        "h52": round(h52, nd), "pct_52wh": pct_52wh, "perf": perf,
        "ath": round(ath, 4), "dath": dath, "path": path_old_ath,
        "adr20": None if not math.isfinite(ad_d[-1]) else round(float(ad_d[-1]), 2),
        "tight": None if not math.isfinite(tr_d[-1]) else round(float(tr_d[-1]), 3),
        "hlr": [None if not math.isfinite(x) else round(float(x), 5) for x in hl_ratio_tail],
        "rs_raw": rs_raw,
        "rs_raw_prev": rs_raw_prev,
        "rs3m_raw": rs3m_raw,
        "rs": None,
        "rs3m": None,
        "rs_chg": None,
        "breadth": {
            "hi52": bool(h_daily[-1] >= h52 * 0.999 and n_d >= 200),
            "lo52": bool(l_daily[-1] <= l52 * 1.001 and n_d >= 200),
        },
        "setups": {},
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
            "h52": round(h52, nd), "pct_52wh": pct_52wh, "perf": perf,
            "ath": round(ath, 4), "dath": dath, "path": path_old_ath,
        }
        if idx_meta:
            chart.update({"k": "idx", "s": idx_meta["name"], "list": idx_meta["list"], "n": idx_meta["n"], "br": idx_meta["br"]})
            if idx_meta.get("g") == "ind":
                chart.update({"g": "ind", "mem": idx_meta["mem"]})

    ema_full_by_tf = {}
    ha_full_by_tf = {}
    for tf in timeframes:
        fr, forming, st, en, _ = res[tf]
        cnt = (limits or CANDLES_TF)[tf]
        fo = fr["o"].to_numpy(dtype=np.float64)
        fh = fr["h"].to_numpy(dtype=np.float64)
        fl = fr["l"].to_numpy(dtype=np.float64)
        fc = fr["c"].to_numpy(dtype=np.float64)

        ha = heiken_ashi(fo, fh, fl, fc)
        ha_full_by_tf[tf] = ha
        hd_v, hs_v = hadelta(ha)

        ema_dict = {}
        ema_tail8 = {}
        ema_full_by_tf[tf] = {}
        for n in EMAS:
            ea = ema_array(fc, n)
            ema_full_by_tf[tf][n] = ea
            ema_tail8[str(n)] = tail_round(ea, nd, 7)
            if need_chart:
                ema_dict[str(n)] = tail_round(ea, nd, cnt)

        ib_c = inside_flags(fh, fl, cnt if need_chart else 7)
        ib_h = inside_flags(ha[1], ha[2], cnt if need_chart else 7)

        summary["tf"][tf] = {
            "f": 1 if forming else 0,
            "cc": [round(float(x), nd) for x in fc[-8:]],
            "ch": [round(float(x), nd) for x in fh[-8:]],
            "hc": [round(float(x), nd) for x in ha[3][-8:]],
            "e": ema_tail8,
            "r": tail_round(sp[tf], 2, 7),
            "hd": tail_sig(hd_v, 7),
            "hs": tail_sig(hs_v, 7),
            "ib": ib_c[-8:],
            "ibh": ib_h[-8:],
        }

        if need_chart:
            fv = fr["v"].to_numpy(dtype=np.float64)
            f_tail = fr.iloc[-(cnt + 1):]
            dates = [d.strftime("%Y-%m-%d") for d in f_tail.index]
            n_tail = len(dates)
            c_mat = np.round(np.column_stack([fo[-n_tail:], fh[-n_tail:], fl[-n_tail:], fc[-n_tail:]]), nd).tolist()
            h_mat = np.round(np.column_stack([ha[0][-n_tail:], ha[1][-n_tail:], ha[2][-n_tail:], ha[3][-n_tail:]]), nd).tolist()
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

    if not idx_meta:
        ed = ema_full_by_tf["D"]
        ew = ema_full_by_tf["W"]
        summary["breadth"].update({
            "e10": bool(n_d >= 10 and last_close > float(ed[10][-1])),
            "e20": bool(n_d >= 20 and last_close > float(ed[20][-1])),
            "e50": bool(n_d >= 50 and last_close > float(ed[50][-1])),
            "e200": bool(n_d >= 200 and last_close > float(ed[200][-1])),
            "w10": bool(len(res["W"][0]) >= 10 and float(res["W"][0]["c"].iat[-1]) > float(ew[10][-1])),
        })
        # A grid request already has the scanner output from the metrics pass.
        # An empty dict is a valid result, distinct from an uncached symbol.
        if cached_setups is not None:
            summary["setups"] = cached_setups
        else:
            summary["setups"] = detect_setups(
                df=df,
                w_df=res["W"][0],
                ema_d=ed,
                ema_w=ew,
                ad_20=float(ad_d[-1]) if math.isfinite(ad_d[-1]) else np.nan,
                tight_ratio=float(tr_d[-1]) if math.isfinite(tr_d[-1]) else np.nan,
                ath=ath,
                res=res,
                ha_by_tf=ha_full_by_tf,
                ema_by_tf=ema_full_by_tf,
                sp_by_tf=sp,
            )

    if need_chart and av_anchors:
        av_out = {}
        for a_ in av_anchors:
            i0 = avwap_anchor(df, "D", a_["d"], "day")
            if i0 is not None:
                av_out[a_["d"]] = avwap_rows(df, i0, limits)
        if av_out:
            chart["av"] = av_out

    return chart, summary


def bar_final(d: date, market: str = "", now=None) -> bool:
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
