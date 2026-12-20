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

    def test_starter_lists(self):
        from market_library import MarketLibrary
        from types import SimpleNamespace
        for us, count in [(False, 36), (True, 6)]:
            book = sources.read_book(us)
            self.assertEqual(len(book["items"]), count)
            if us:
                self.assertTrue(all(i["category"] == "Broad" and i["kind"] == "Index" for i in book["items"]))
                continue  # Constituents are fetched into the screened local universe.
            self.assertTrue(all(i["mem"] for i in book["items"]))
            symbols = MarketLibrary.starter_symbols(SimpleNamespace(book=book))
            self.assertGreater(len(symbols), 400)
            self.assertEqual(len(symbols), len(set(symbols)))
