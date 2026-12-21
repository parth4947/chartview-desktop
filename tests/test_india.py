from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from markets import india


def row(code, key, cap=india.MIN_CAP, label="Steel", ex="NSE", kind="stock", name="Company"):
    return {"s": f"{ex}:{code}", "d": [code, name, kind, ["common"], ex, cap, 2,
            "INR", "Sector", label, 1797565500, f"INE{key:09d}"]}


def parse(*rows):
    return india.parse_screen({"totalCount": len(rows), "data": rows})


class IndiaIndustries(unittest.TestCase):
    def test_boundaries_and_exchange_preference(self):
        sample = parse(row("OLD", 1, ex="BSE"), row("M&M", 1),
                       row("B", 2, india.LOW_CAP - 1, ex="BSE"),
                       row("C", 3, india.LOW_CAP), row("D", 4, india.MIN_CAP - 1),
                       row("SECOND", 3, ex="BSE"))
        self.assertEqual(set(sample["stocks"]), {"NSE:M_M", "BSE:B", "NSE:C"})
        self.assertEqual(india.low_caps(sample), {"NSE:M_M": 1000, "BSE:B": 4999})

    def test_major_members_keep_index_and_require_priced_known_cap(self):
        from threading import RLock
        from types import SimpleNamespace
        from chartview import ChartviewEngine
        eng = ChartviewEngine.__new__(ChartviewEngine)
        eng.lock = RLock()
        eng.market = ""
        eng.india_screen = parse(row("BIG", 1, india.LOW_CAP), row("SMALL", 2, india.LOW_CAP - 1),
                                 row("MISSING", 3, india.LOW_CAP), row("EXTRA", 4, india.LOW_CAP))
        eng.export_symbols = ["NSE:BIG", "NSE:SMALL", "NSE:UNKNOWN"]
        members = eng.export_symbols + ["NSE:MISSING", "NSE:EXTRA"]
        eng.summaries = {t: {"rs": 88} for t in members if t != "NSE:MISSING"}
        eng.idx_data = {"IDX:X": {"mem": members, "df": object()}}
        eng.library = SimpleNamespace(sectors={}, industries={})
        eng.research = SimpleNamespace()
        view = eng.major_view()
        self.assertEqual(view.export_symbols, ["NSE:BIG"])
        self.assertEqual(view.idx_data["IDX:X"]["mem"], ["NSE:BIG", "NSE:EXTRA"])
        self.assertIs(view.idx_data["IDX:X"]["df"], eng.idx_data["IDX:X"]["df"])
        self.assertEqual(len(eng.idx_data["IDX:X"]["mem"]), 5)

    def test_trust_exclusion_and_business_overrides(self):
        trust = "Investment Trusts/Mutual Funds"
        sample = parse(row("GROWW", 1, label=trust), row("NHIT", 2, label=trust),
                       row("EMBASSY.RR", 3, label="Real Estate Investment Trusts"),
                       row("INDIGRID", 4, label="Financial Conglomerates", name="IndiGrid Infrastructure Trust"),
                       row("ETF", 5, kind="fund"), row("NSDL", 6, label="Savings Banks", ex="BSE"),
                       row("MASTERTR", 7, label="Investment Banks/Brokers", name="Master Trust Limited"))
        self.assertEqual(india.groups(sample), [{"name": "Brokers & Exchanges",
                         "symbols": ["BSE:NSDL", "NSE:GROWW", "NSE:MASTERTR"]}])

    def test_seed_without_import_or_network(self):
        with tempfile.TemporaryDirectory() as td, patch.object(india.requests, "post") as post:
            screen, warning = india.screen(Path(td) / "industries.json", False)
            post.assert_not_called()
        self.assertIsNone(warning)
        india.validate(screen, screen)
        groups = india.groups(screen)
        self.assertEqual(sum(len(g["symbols"]) for g in groups), len(screen["stocks"]))
        self.assertTrue(all(len(g["symbols"]) >= 3 for g in groups))
        for sym, name in [("GROWW", "Brokers & Exchanges"), ("WAAREEENER", "Solar Equipment"),
                          ("ASTRAMICRO", "Aerospace & Defence"),
                          ("MAZDOCK", "Shipbuilding"), ("SBIN", "PSU Banks")]:
            self.assertEqual(screen["stocks"]["NSE:" + sym][1], name)
        self.assertEqual(len(india.BY_SYMBOL), sum(len(s.split()) for s in india.EXCEPTIONS.values()))

    def test_equal_weight_uses_only_priced_stocks(self):
        from chartview import ChartviewEngine
        import pandas as pd
        def bars(start, end):
            return pd.DataFrame({key: [start, end] for key in "ohlcv"},
                                index=pd.date_range("2026-12-17", periods=2))
        prices = {"A": bars(100, 110), "B": bars(2000, 1900),
                  "C": bars(5, 5.5), "D": bars(10, None)}
        result = ChartviewEngine._build_equal_weight_df(None, prices, 1.0)
        self.assertAlmostEqual(result.c.iloc[-1], 1050)

    def test_bad_refresh_retains_last_complete_cache(self):
        with tempfile.TemporaryDirectory() as td, patch.object(india.requests, "post") as post:
            path = Path(td) / "industries.json"
            path.write_text(india.SEED.read_text(encoding="utf8"), encoding="utf8")
            original = path.read_bytes()
            for total in (1, 2):
                post.return_value.json.return_value = {"totalCount": total, "data": [row("S", 1)]}
                screen, warning = india.screen(path, True)
                self.assertIn("NSE:GROWW", screen["stocks"])
                self.assertIn(screen["day"], warning)
                self.assertEqual(path.read_bytes(), original)
