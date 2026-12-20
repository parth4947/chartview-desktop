import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from openpyxl import Workbook
from chartview import parse_symbols_from_bytes
from markets import us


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
        self.assertEqual(list(us.themes(stocks)), [dict(name="Memory & storage", symbols=["NASDAQ:MU","NASDAQ:WDC","NASDAQ:STX"])])
        self.assertEqual(list(us.themes(stocks[:2])), [])

    def test_focus_uses_liquid_peers_but_keeps_every_eligible_member(self):
        rows = {f"NYSE:{i}":dict(sector=sector, turnover=12e6, perf=move, swing=3)
                for i, (sector, move) in enumerate([("Slow",1)]*6+[("Fast",-7)]*6+[("Tiny",21)]*4)}
        rows["NYSE:11"]["turnover"] = 100
        top = us.focus(rows,"sector",1)
        self.assertEqual(top[0]["name"], "Fast")
        self.assertEqual(len(top[0]["symbols"]), 6)
