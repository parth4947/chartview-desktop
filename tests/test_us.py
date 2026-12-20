import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from openpyxl import Workbook
from chartview import parse_symbols_from_bytes
from markets import us, us_groups


def sample(symbol="ABC", market="NYSE", kind="stock", specs="common", price=11, cap=500_000_000):
    return {"s": f"{market}:{symbol}", "d": [
        symbol, "Company", kind, [specs], market, cap, price, "USD", "Electronic Technology",
        "Semiconductors", 6, 1_000_000, 1780675800, 3]}


class StockTests(unittest.TestCase):
    def test_major_requires_both_size_and_turnover(self):
        self.assertTrue(us.major(dict(cap=1_000_000_000, turnover=25_000_000)))
        self.assertFalse(us.major(dict(cap=999_999_999, turnover=100_000_000)))
        self.assertFalse(us.major(dict(cap=20_000_000_000, turnover=24_999_999)))
        self.assertFalse(us.major(dict(cap=2_000_000_000, turnover=0)))

    def test_exact_boundaries_and_stock_only(self):
        rows = [sample(), sample("DEF", "NASDAQ", cap=1_000_000_000), sample("G", cap=499_999_999),
                sample("H", price=10), sample("I", market="AMEX"), sample("J", kind="fund"),
                sample("K", specs="preferred"), sample("L", kind="dr"), sample("M", kind="warrant"),
                sample("N", price=None), sample("O")]
        rows[-1]["d"][12] -= 86400
        stocks = us.parse_screen(dict(data=rows, totalCount=len(rows)))["stocks"]
        self.assertEqual(list(stocks), ["NYSE:ABC", "NASDAQ:DEF"])
        self.assertEqual([s for s in stocks if stocks[s]["cap"] < us.LOW_CAP], ["NYSE:ABC"])

    def test_incomplete_update_preserves_cache(self):
        with TemporaryDirectory() as folder, patch.object(us.requests,"post") as post:
            cache = Path(folder) / "universe.json"
            previous = {"day":"2026-06-01", "stocks":{}}
            cache.write_text(json.dumps(previous))
            for count in (1, 400):
                post.return_value.json.return_value = {"data":[sample()], "totalCount":count}
                with self.assertRaises(ValueError):
                    us.screen(cache, True)
                self.assertEqual(us.screen(cache, False), previous)

    def test_file_imports_resolve_bare_tickers_and_honor_exchange(self):
        active = ["NYSE:IBM", "NASDAQ:NVDA", "NYSE:BRK.B"]
        raw = b"Symbol\nIBM\nNVDA\nNYSE:IBM\nBRK-B\nNYSE:NVDA\nAMEX:XYZ\n"
        parsed = parse_symbols_from_bytes("sample.csv", raw, "AUTO")
        self.assertEqual(us.resolve_symbols(parsed, active), (active, ["NYSE:NVDA","AMEX:XYZ"]))
        wb = Workbook()
        wb.active.append(["Exchange","Ticker"])
        wb.active.append(["NYSE","IBM"])
        wb.active.append(["NASDAQ","IBM"])
        buf = io.BytesIO()
        wb.save(buf)
        parsed = parse_symbols_from_bytes("sample.xlsx", buf.getvalue(), "AUTO")
        self.assertEqual(us.resolve_symbols(parsed,active), (["NYSE:IBM"],["NASDAQ:IBM"]))

    def test_rosters_cannot_reintroduce_outside_stocks(self):
        active = ["NYSE:IBM","NYSE:BRK.B","NASDAQ:MU"]
        ref = dict(file="sp500",mem=["US:IBM","US:BRK-B","US:SPY","US:UNKNOWN"])
        self.assertEqual(us.roster(ref,active),active[:2])
        self.assertEqual(us.roster(dict(file="composite"),active),active[-1:])
        stocks = ["NASDAQ:MU","NASDAQ:STX","NASDAQ:WDC"]
        self.assertEqual(list(us.themes(stocks)), [dict(name="Memory supply chain", symbols=["NASDAQ:MU","NASDAQ:WDC","NASDAQ:STX"])])
        self.assertEqual(list(us.themes(stocks[:2])), [])

    def test_primary_business_maps_old_cache_without_changing_stock_screen(self):
        raw = {t: dict(industry=label, sector="Technology", cap=600e6, turnover=100) for t, label in [
            ("NASDAQ:NVDA","Semiconductors"), ("NASDAQ:MU","Semiconductors"),
            ("NASDAQ:AMAT","Industrial Machinery"), ("NASDAQ:PANW","Packaged Software"),
            ("NYSE:V","Finance/Rental/Leasing"), ("NYSE:MA","Finance/Rental/Leasing"),
            ("NYSE:XYZ","Miscellaneous Commercial Services"), ("NASDAQ:NEW","New business")]}
        result = us_groups.classify(raw)
        self.assertEqual(result.keys(), raw.keys())
        self.assertEqual(raw["NASDAQ:MU"]["industry"], "Semiconductors")
        self.assertEqual(result["NASDAQ:NVDA"]["industry"], "Semiconductors")
        self.assertEqual(result["NASDAQ:MU"]["industry"], "Memory & Storage")
        self.assertEqual(result["NASDAQ:AMAT"]["industry"], "Chip Equipment")
        self.assertEqual(result["NASDAQ:PANW"]["industry"], "Cybersecurity")
        self.assertEqual(result["NASDAQ:NEW"]["industry"], "New business")
        self.assertEqual(result["NYSE:MA"]["sector"], "Financials")
        self.assertFalse(us.major(result["NYSE:MA"]))
        self.assertEqual(us_groups.groups(result, "industry"),
                         [dict(name="Payments", symbols=["NYSE:MA", "NYSE:V", "NYSE:XYZ"])])

    def test_industry_rules_are_unambiguous(self):
        names = [name for family in us_groups.CLASSIFICATION.values() for name in family]
        sources = [label for family in us_groups.CLASSIFICATION.values()
                   for raw in family.values() for label in raw.split("|") if label]
        symbols = [s for tickers in us_groups.OVERRIDES.values() for s in tickers.split()]
        for values in (names, sources, symbols):
            self.assertEqual(len(values), len(set(values)))
        self.assertTrue(set(us_groups.OVERRIDES).issubset(names))
        self.assertTrue(us_groups.QUICK_SECTORS.issubset(us_groups.CLASSIFICATION))

    def test_no_activity_cutoff_or_overlapping_primary_groups(self):
        rows = {f"NYSE:{i}":dict(industry=str(i//3), turnover=1) for i in range(90)}
        baskets = us_groups.groups(rows, "industry")
        self.assertEqual(len(baskets), 30)
        self.assertCountEqual([tv for group in baskets for tv in group["symbols"]], rows.keys())
