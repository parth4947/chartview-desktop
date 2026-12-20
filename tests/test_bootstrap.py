import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
import market_sources as sources


class BootstrapTest(unittest.TestCase):
    def test_empty_market_install(self):
        day = '2026-01-05'
        row = [day, 10, 12, 9, 11, 100]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for market in ('india', 'us'):
                seed = (sources.ROOT / (market + '.json')).read_bytes()
                (root / (market + '.json')).write_bytes(seed)
                with patch.object(sources, 'ROOT', root), patch.object(sources, 'get', return_value=b''), patch.object(sources, 'nse_rows', return_value={'nifty 50': row}), patch.object(sources, 'us_rows', return_value=[row]):
                    book = sources.read_book(market == 'us')
                    self.assertTrue(all(not i['bars'] for i in book['items']))
                    self.assertFalse(sources.refresh_prices(book, [day]))
                    saved = sources.read_book(market == 'us')
                    self.assertTrue(any(i['bars'] == [row] for i in saved['items']))

    def test_india_upgrade_retains_cached_prices_and_loads_new_indices(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "india.json").write_bytes((sources.ROOT / "india.json").read_bytes())
            with patch.object(sources, "ROOT", root):
                book = sources.read_book(False)
                book["items"] = [i for i in book["items"] if i["ticker"] != "NIFTY_EV"]
                row = ["2026-11-12", 10, 12, 9, 11, 100]
                for item in book["items"]:
                    item["bars"] = [row]
                    if item["name"] == "Nifty Energy":
                        item["category"] = "Sector"
                sources.store(book)
                updated = sources.read_book(False)
                groups = {item["name"]: item for item in updated["items"]}
                self.assertEqual(groups["Nifty Energy"]["category"], "Theme")
                self.assertEqual(groups["Nifty 50"]["bars"], [row])
                self.assertIn("NSE:ASTRAMICRO", groups["Nifty India Defence"]["mem"])
                ev = groups["Nifty EV & New Age Automotive"]
                self.assertTrue(ev["mem"])
                self.assertFalse(ev["bars"])
                sessions = [f"2026-11-{n}" for n in range(12, 16)]
                def report(raw, day):
                    return {"nifty 50": [day] + row[1:], ev["name"].lower(): [day] + row[1:]}
                with patch.object(sources, "get", return_value=b""), patch.object(sources, "nse_rows", report):
                    self.assertFalse(sources.refresh_prices(updated, sessions))
                self.assertEqual([b[0] for b in ev["bars"]], sessions)

    def test_starter_lists(self):
        from market_library import MarketLibrary
        from types import SimpleNamespace
        for us, count in [(False, 41), (True, 6)]:
            book = sources.read_book(us)
            self.assertEqual(len(book["items"]), count)
            if us:
                self.assertTrue(all(i["category"] == "Broad" and i["kind"] == "Index" for i in book["items"]))
                continue  # Constituents are fetched into the screened local universe.
            self.assertTrue(all(i["mem"] for i in book["items"]))
            symbols = MarketLibrary.starter_symbols(SimpleNamespace(book=book))
            self.assertGreater(len(symbols), 400)
            self.assertEqual(len(symbols), len(set(symbols)))
