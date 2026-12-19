import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

from market_library import MarketLibrary
from research import Research


class PocketTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.lib = MarketLibrary.__new__(MarketLibrary)
        self.lib.us = False
        self.lib.sectors = {s: 'Realty' for s in 'ABC'}
        self.lib.book = {'sector': dict.fromkeys('ABCD', 'Realty'), 'industry': {}}
        self.lib.industries = self.lib.estimated = self.lib.raw_industry = {}
        stocks = {s: dict(last_day='2026-12-17', setups={'cup': {'stage':'forming'}}) for s in 'ABC'}
        eng = self.lib.engine = SimpleNamespace(
            market_asof='2026-12-17', market='', summaries=stocks,
            read_dismissed=lambda: {'cup':['B']},
            idx_data={'IDX:X':dict(name='X',g='ref',category='Theme',mem=list('ABCD'))})
        eng.research = Research(eng, Path(temp.name))
        with eng.research.store() as db:
            db.executemany('INSERT INTO snapshots VALUES (?,?)', [
                ('2026-12-16',json.dumps({'A':{'cup':'breakout'},'B':{'cup':'forming'}})),
                ('2026-12-15',json.dumps({'A':{'cup':'forming'}}))])
        self.body = dict(base=list('AB'), symbols=['A'],setup='cup',stage='forming')

    def test_scope_roster_and_saved_date(self):
        result = self.lib.pockets(self.body)
        for key in ('ref','sector'):
            g = result['groups'][key][0]
            self.assertEqual((g['n'],g['total'],g['hits']), (2,4,['A']))
            self.assertEqual((g['prior'],g['current'],g['common']), (0,1,2))
        earlier = self.lib.pockets(dict(self.body,compare='2026-12-15'))
        row = earlier['groups']['sector'][0]
        self.assertEqual((row['prior'],row['common']), (1,1))
        self.assertEqual(earlier['baseline_change'],0)

    def test_partial_filter_does_not_claim_history(self):
        result = self.lib.pockets(dict(self.body,symbols=[]))
        self.assertIsNone(result['previous'])
        self.assertIsNone(result['groups']['sector'][0]['prior'])
