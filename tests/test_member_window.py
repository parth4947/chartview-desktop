"""Checks for the stock side of Markets, without a live feed or personal database."""
import sqlite3
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

import pandas as pd

from market_library import MarketLibrary, member_ranks


def prices():
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE daily(sym TEXT, d TEXT, c REAL)")
    db.executemany("INSERT INTO daily VALUES (?,?,?)", [
        ("A", "2026-01-01", 10), ("A", "2026-01-03", 11),
        ("B", "2026-01-02", 6), ("B", "2026-01-03", 7),
        ("C", "2026-01-01", 100), ("C", "2026-01-03", 55),
    ])
    return db


class WindowTests(unittest.TestCase):
    def setUp(self):
        self.library = MarketLibrary.__new__(MarketLibrary)
        self.engine = self.library.engine = SimpleNamespace(
            idx_data={"group": {"name": "Test", "mem": list("ABCD")}},
            summaries={"A": {"rs": 91}, "B": {}, "C": {}},
            extra_symbols=set(), open_db=prices, read_adjustments=lambda: {},
            verified_prices={}, auto_adjust_on=lambda: False,
        )

    def window(self):
        return self.library.member_window("group", "2026-01-01", "2026-01-03")

    def test_exact_dates_and_unpriced_members(self):
        self.engine.summaries["A"].update(rs3m=75, rs1m=61)
        result = self.window()
        self.assertEqual(result["ranks"]["A"], [91, 75, 61])
        self.assertEqual(result["ranks"]["B"], [None, None, None])
        self.assertEqual(result["symbols"], list("ABCD"))
        self.assertEqual(result["prices"]["A"], [10, 11, 91])
        self.assertEqual(result["prices"]["B"], [None, 7, None])
        self.assertNotIn("D", result["prices"])

    def test_group_medians_ignore_unavailable_periods(self):
        stocks = [{"rs": 88, "rs3m": 76}, {"rs": 92, "rs3m": 54}, {"rs3m": 80}]
        self.assertEqual(member_ranks(stocks), {"rs": 90, "rs3m": 76, "rs1m": None})

    def test_supplement_uses_its_own_adjusted_chart_history(self):
        self.engine.extra_symbols = {"C"}
        frame = pd.DataFrame({"c": [50, 55]}, index=pd.to_datetime(["2026-01-01", "2026-01-03"]))
        aux = self.engine.supplement = SimpleNamespace(
            open_db=prices, verified_prices={"C": True}, auto_adjust_on=lambda: False,
            load_prices_df=Mock(return_value=(frame, [])),
        )
        self.assertEqual(self.window()["prices"]["C"], [50, 55, None])
        aux.load_prices_df.assert_called_once()
