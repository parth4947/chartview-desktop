"""Verified corrections to historical OHLC. Never rewrite provider candles.

Each boundary has an observed open/previous-close ratio. A changed ratio
(e.g. corrected upstream, even after a later uniform split) invalidates
the old rule. An explicit user adjustment, including 1, takes precedence.
"""
import csv
import math
from pathlib import Path
from collections import defaultdict

with Path(__file__).with_name("history_rules.csv").open(encoding="utf-8-sig",newline="") as f:
    RULES = list(csv.DictReader(f))


def resolve(db, manual):
    active = defaultdict(list)
    for r in RULES:
        tv, day = r["ticker"], r["effective"]
        if any(d == day for d, _ in manual.get(tv, ())):
            continue
        boundary = db.execute("SELECT o FROM daily WHERE sym=? AND d=?", (tv,day)).fetchone()
        if not boundary:
            continue
        prior = db.execute("SELECT d,c FROM daily WHERE sym=? AND d<? ORDER BY d DESC LIMIT 1",
                           (tv,day)).fetchone()
        if not prior or prior[0] != r["previous"] or prior[1] <= 0:
            continue
        raw = boundary[0] / prior[1]
        factor = float(r["factor"])
        if (math.isclose(raw, float(r["open_ratio"]), rel_tol=0.0005)
                and abs(math.log(raw / factor)) < abs(math.log(raw))):
            active[tv].append((day, factor, r["evidence"]))
    return dict(active)


def apply(frame, rules):
    # Anchor all views, including replay cutoffs before a boundary, to
    # today's price basis. No future observation enters an indicator.
    for day, factor, _ in rules:
        before = frame.index < day
        cols = ["o", "h", "l", "c"]
        frame.loc[before, cols] = frame.loc[before, cols] * factor
    return frame


def signature(tv, manual, resolved):
    value = manual.get(tv, [])
    if tv in resolved:
        return [value, "verified-v1", resolved[tv]]
    return value

