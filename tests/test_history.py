"""Run from v16_2 with python -B -m unittest discover -s tests."""
from datetime import date
import sqlite3
import unittest
import pandas as pd
import numpy as np
from indicators import heiken_ashi, find_events, rsi_spread
from price_history import resolve, apply

class TestHistory(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("CREATE TABLE daily (sym TEXT, d TEXT, o REAL, c REAL)")
        self.db.executemany("INSERT INTO daily VALUES ('NSE:RAYMOND',?,?,?)", [
            ("2024-07-10",3100,3156.1),("2024-07-11",1906,2001.3),
            ("2025-05-13",1500,1564.3),("2025-05-14",525,551.2)])
    def test_two_events_and_unchanged_volumes(self):
        rules=resolve(self.db,{})["NSE:RAYMOND"]
        data=pd.DataFrame([[100.,110.,95.,105.,1000.]]*3,
            index=pd.to_datetime(["2024-06-28","2024-07-11","2025-05-14"]),columns=list("ohlcv"))
        adjusted=apply(data.copy(),rules)
        np.testing.assert_allclose(adjusted.c,[105*.61894431/3,35,105])
        np.testing.assert_array_equal(data.v,adjusted.v)
        self.assertAlmostEqual(apply(data.iloc[:1].copy(),rules).c.iloc[0],adjusted.c.iloc[0])
    def test_provider_already_adjusted(self):
        self.db.execute("UPDATE daily SET c = c / 3 WHERE d='2025-05-13'")
        self.assertEqual([r[0] for r in resolve(self.db,{})['NSE:RAYMOND']],['2024-07-11'])
    def test_manual_override_wins(self):
        key='NSE:RAYMOND'
        self.assertEqual(resolve(self.db,{key:[('2024-07-11',1),('2025-05-14',.33)]}),{})
    def test_path_dependence(self):
        price=np.arange(100.,130.)
        ho,hh,hl,hc=heiken_ashi(price,price+2,price-2,price)
        self.assertAlmostEqual(ho[1],100.)
        self.assertNotAlmostEqual(ho[20],heiken_ashi(*(p[20:] for p in (price,price+2,price-2,price)))[0][0])
        self.assertEqual(rsi_spread(price)[-1],0.)
    def test_crossings_require_a_transition(self):
        rule=dict(type="price",dir="above",level=100.)
        points=[(date(2025,1,i+1),p) for i,p in enumerate([98.,100.,101.,102.,99.,101.])]
        self.assertEqual([d.day for d,_ in find_events(points,rule,date(2025,1,1))],[3,6])
        self.assertEqual([d.day for d,_ in find_events(points,rule,date(2025,1,3))],[6])
