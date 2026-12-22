import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from research import Research


class JournalRankTests(unittest.TestCase):
    def test_new_observations_use_dated_quarter_rank_and_keep_old_annual_values(self):
        stock = dict(last_day="2026-11-05", last=105, rs=93, rs3m=65)
        eng = SimpleNamespace(market="", summaries={"NSE:X": stock}, tracker_ranks=Mock())
        eng.tracker_ranks.get.return_value = {"NSE:X": (93, 65, 47)}
        with tempfile.TemporaryDirectory() as root:
            journal = Research(eng, Path(root))
            with journal.store() as db:
                db.execute("INSERT INTO entries(tv,day,setups,rs) VALUES('NSE:X','2026-11-04','{}',91)")
            journal.record({"tv": "NSE:X", "day": "2026-11-05"})
            eng.tracker_ranks.get.assert_called_once_with(eng, "2026-11-05")
            rows = journal.journal({"notesOnly": True})["rows"]
            self.assertEqual([(r["rs_period"], r["rs"]) for r in rows], [("3M", 65), ("12M", 91)])
