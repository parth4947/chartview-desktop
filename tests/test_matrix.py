import sqlite3
import unittest
from datetime import date
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
import pandas as pd

from indicators import resample_ohlcv, rsi_spread, spread_signals, spread_matches

from market_library import MarketLibrary


class MatrixTests(unittest.TestCase):
    def setUp(self):
        self.lib = MarketLibrary.__new__(MarketLibrary)
        self.eng = self.lib.engine = SimpleNamespace(
            idx_data={
                "X": {"name": "Example", "g": "ref", "category": "Sector", "mem": ["A", "B", "MISSING"]},
                "Y": {"g": "ref", "category": "Sector", "mem": ["A"]},
                "Z": {"g": "ref", "category": "Theme", "mem": ["C"]},
            },
            summaries={"A": {}, "B": {}, "C": {}}, extra_symbols=set(),
            open_db=lambda: sqlite3.connect(":memory:"), read_adjustments=lambda: {},
            verified_prices={}, auto_adjust_on=lambda: False,
        )
        self.frame = pd.DataFrame(
            [[10, 12, 9, 11, 100], [11, 14, 10, 12, 150], [12, 90, 1, 80, 200]],
            columns=["o", "h", "l", "c", "v"],
            index=pd.to_datetime(["2026-12-14", "2026-12-15", "2026-12-16"]),
        )
        self.eng.load_prices_df = Mock(return_value=(self.frame, []))

    def test_membership_and_deduplication(self):
        self.eng.auto_adjust_on = lambda: True
        result = self.lib.matrix("Sector", "2026-12-14", "2026-12-15")
        self.assertEqual(result["members"], {"X": ["A", "B", "MISSING"], "Y": ["A"]})
        self.assertEqual(result["prices"], {"A": [11, 12, None], "B": [11, 12, None]})
        self.assertEqual(self.eng.load_prices_df.call_count, 2)

    def test_adr_filters_use_selected_end_and_preserve_the_group(self):
        dates = pd.bdate_range("2026-01-01", periods=21).strftime("%Y-%m-%d").tolist()
        def prices():
            db = sqlite3.connect(":memory:")
            db.execute("CREATE TABLE daily(sym TEXT, d TEXT, h REAL, l REAL, c REAL)")
            db.executemany("INSERT INTO daily VALUES (?,?,?,?,?)",
                           [(s,d,104 if i<20 else 204,100,101)
                            for s in ("A","B") for i,d in enumerate(dates) if s=="A" or i>0])
            return db
        self.eng.open_db = prices
        self.eng.summaries["A"].update(last_day=dates[-1], adr20=9, rs=88)
        old = self.lib.matrix("Sector", dates[0], dates[-2], (4,4))
        self.assertEqual(old["members"], {"X":["A"], "Y":["A"]})
        self.assertEqual(old["prices"]["A"][2], 88)
        self.assertEqual(self.lib.member_window("X", dates[0], dates[-2], (4,4))["symbols"], ["A"])
        self.assertEqual(self.lib.matrix("Sector", dates[0], dates[-1], (0,4))["members"]["X"], [])
        self.assertEqual(self.lib.members("X")["symbols"], ["A","B","MISSING"])

    def test_spread_as_of_each_period_including_partial_bars(self):
        dates = pd.bdate_range("2016-01-01", periods=2200)
        close = 100 + np.random.default_rng(42).normal(size=len(dates)).cumsum()
        frame = pd.DataFrame(dict(o=close,h=close,l=close,c=close,v=1), index=dates)
        for tf in "DWMQ":
            codes = spread_signals(frame, tf)
            for i in [13,14,15,74,302,943,1753,2186,2193,2199]:
                bars = resample_ohlcv(frame.iloc[:i+1],tf,dates[i].date())[0]
                values = rsi_spread(bars.c.to_numpy())[-2:]
                summary = {"tf":{tf:{"r":[round(v,2) if np.isfinite(v) else None for v in values]}}}
                for condition,allowed in [("positive",(1,2)),("negative",(-1,-2)),("up",(2,)),("down",(-2,))]:
                    self.assertEqual(spread_matches(summary,(tf,condition)), codes[i] in allowed,(tf,i,condition))
        self.lib._spread_cache = {}
        self.eng.chart_generation = 1
        self.eng.auto_adjust_on = lambda: True
        self.eng.load_prices_df.return_value = (frame, [])
        codes = spread_signals(frame, "W")
        for signal,condition in [(2,"up"),(-2,"down")]:
            day = dates[np.flatnonzero(codes==signal)[0]].date().isoformat()
            self.assertEqual(self.lib.stock_matches(["A"],day,None,("W",condition)), {"A"})
        self.assertEqual(self.eng.load_prices_df.call_count,1)

    def test_adjustment_boundary_respects_chart_history(self):
        def prices():
            db = sqlite3.connect(":memory:")
            db.execute("CREATE TABLE daily(sym TEXT, d TEXT, c REAL)")
            db.executemany("INSERT INTO daily VALUES ('A',?,?)",
                           [("2026-12-14", 22), ("2026-12-15", 12), ("2026-12-16", 80)])
            return db
        self.eng.open_db = prices
        self.eng.verified_prices = {"A": [("2026-12-15", .5, "split")]}
        self.assertEqual(self.lib._window_prices(["A"], "2026-12-15", "2026-12-16")["A"][:2], [12, 80])
        self.eng.load_prices_df.assert_not_called()
        self.assertEqual(self.lib._window_prices(["A"], "2026-12-14", "2026-12-15")["A"][:2], [11, 12])
        self.eng.load_prices_df.assert_called_once()

    def test_partial_week_and_month_cannot_include_future_bars(self):
        end = date(2026, 12, 15)
        for tf in ("W", "M"):
            chart = self.lib.preview("A", end, tf)
            self.assertEqual(chart["bars"], [["2026-12-14", 10, 14, 9, 12, 250]])
            self.assertEqual(chart["last"], "2026-12-15")
        self.assertEqual(len(self.lib.preview("A", end, "D")["bars"]), 2)
        self.assertIsNone(self.lib.preview("A", date(2026, 12, 13), "M"))

    def test_ema_before_slice_and_visual_anchor_without_screen_qualification(self):
        dates = pd.bdate_range("2025-01-01", periods=370)
        close = pd.Series(range(1, 371), index=dates, dtype=float)
        frame = pd.DataFrame({"o": close - .5, "h": close + 1, "l": close - 1,
                              "c": close, "v": close * 3})
        frame.iloc[320, 1] = 500
        frame.iloc[348, 1] = 800  # excluded recent week
        frame.iloc[350, 1] = 900  # not yet observed
        self.eng.load_prices_df.return_value = frame, []
        end = dates[349].date()
        expected = frame.iloc[320:350]
        av = (expected[["o", "h", "l", "c"]].mean(axis=1) * expected.v).sum() / expected.v.sum()
        self.eng.summaries["A"] = {"setups": {}}
        for tf, freq in [("D", None), ("W", "W-SUN"), ("M", "M")]:
            result = self.lib.preview("A", end, tf)
            self.assertEqual(result["anchor"], dates[320].date().isoformat())
            self.assertAlmostEqual(result["lines"]["avwap"][-1], av, places=5)
            self.assertIsNone(result["lines"]["avwap"][0])
            series = close.iloc[:350]
            if freq:
                series = series.groupby(series.index.to_period(freq)).last()
            for n in (10, 20):
                ema = series.ewm(span=n, adjust=False).mean().tail(96)
                self.assertEqual(result["lines"]["ema"+str(n)], [round(v, 6) for v in ema])
        frame["v"] = 0
        self.assertNotIn("avwap", self.lib.preview("A", end, "D")["lines"])

    def test_sparklines_match_preview_and_omit_stale_stocks(self):
        dates = pd.bdate_range("2024-01-01", periods=405)
        self.frame = pd.DataFrame({"o": 2., "h": 500., "l": 1., "c": range(1, 406), "v": 50.}, index=dates)
        self.eng.load_prices_df.return_value = self.frame, []
        def db():
            conn = sqlite3.connect(":memory:")
            conn.execute("CREATE TABLE daily(sym TEXT,d TEXT,c REAL)")
            conn.executemany("INSERT INTO daily VALUES ('A',?,?)", zip(dates.strftime("%Y-%m-%d"),range(1, 406)))
            conn.execute("INSERT INTO daily VALUES ('B','2024-03-01',20)")
            return conn
        self.eng.open_db = db
        end = dates[397].date()
        for tf in ("D", "W", "M"):
            points = self.lib.matrix_lines(["A", "B", "A", "unknown"], end, tf)
            self.assertEqual(list(points), ["A"])
            bars = self.lib.preview("A", end, tf)["bars"]
            self.assertEqual(points["A"], [row[4] for row in bars[-60:]])
        self.eng.verified_prices = {"A": [("2025-01-01", .5, "split")]}
        self.frame["c"] *= .5
        self.assertEqual(self.lib.matrix_lines(["A"], end, "D")["A"][-1], 199.)

    def test_stock_avwap_matches_hover_even_if_anchor_precedes_visible_bars(self):
        dates = pd.bdate_range("2024-01-01", periods=405)
        close = pd.Series(range(100, 505), index=dates, dtype=float)
        frame = pd.DataFrame({"o": close-1, "h": close+2, "l": close-2, "c": close, "v": close*10})
        frame.iloc[306, 1] = 750
        frame.iloc[400, 1] = 900  # beyond the replay date
        self.eng.load_prices_df.return_value = frame, []
        def db():
            conn = sqlite3.connect(":memory:")
            conn.execute("CREATE TABLE daily(sym TEXT,d TEXT,o REAL,h REAL,l REAL,c REAL,v REAL)")
            conn.executemany("INSERT INTO daily VALUES ('A',?,?,?,?,?,?)",
                             [(d.date().isoformat(), *vals) for d, *vals in frame.itertuples(name=None)])
            return conn
        self.eng.open_db = db
        end = dates[397].date()
        for tf in ("D", "W", "M"):
            mini = self.lib.matrix_lines(["A", "B"], end, tf, avwap=True)
            self.assertNotIn("B", mini)
            hover = self.lib.preview("A", end, tf)
            self.assertEqual(hover["anchor"], dates[306].date().isoformat())
            self.assertEqual(mini["A"]["avwap"], hover["lines"]["avwap"][-60:])
            self.assertEqual(mini["A"]["closes"], self.lib.matrix_lines(["A"], end, tf)["A"])
            self.assertNotIn("avwap", self.lib.preview("X", end, tf)["lines"])
        self.eng.auto_adjust_on = lambda: True
        frame["v"] = 0
        self.assertIsNone(self.lib.matrix_lines(["A"], end, "W", avwap=True)["A"]["avwap"])
