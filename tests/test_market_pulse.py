import sqlite3
import unittest
from types import SimpleNamespace
from threading import RLock
from unittest.mock import Mock

import numpy as np
import pandas as pd

from indicators import compute_symbol, rs_ranks, weighted_rs
from market_pulse import TrackerRanks, aggregate, grid_frame, participation
from market_library import MarketLibrary


def prices(closes):
    dates = pd.bdate_range("2024-01-01", periods=len(closes))
    return pd.DataFrame([(x, x+1, x-1, x, 100) for x in closes],
                        columns=list("ohlcv"), index=dates)


class ParticipationTests(unittest.TestCase):
    def test_matches_cutoff_snapshots_including_partial_weeks(self):
        frame = prices(100 + np.sin(np.arange(410)/8)*20)
        result = aggregate({"NSE:X": participation(frame)})
        self.assertEqual(len(result["history"]), 252)
        for row in result["history"][-12:]:
            through = frame.loc[:row["day"]]
            _, summary = compute_symbol(through, "NSE:X", "", through.index[-1].date(), cached_setups={})
            for k in ("e10", "e20", "e50", "e200", "w10", "hi52", "lo52"):
                self.assertEqual(row[k], summary["breadth"][k], (k, row["day"]))
            self.assertEqual(row["adv"], summary["chg"] > 0)
            self.assertEqual(row["dec"], summary["chg"] < 0)

    def test_highs_and_lows_require_200_bars_and_roll_off(self):
        highs = prices([500]+[100]*252)
        lows = prices([5]+[100]*252)
        days = aggregate({"H": participation(highs), "L": participation(lows)})["history"]
        self.assertEqual([d["hi52"] for d in (days[197],days[198],days[-2],days[-1])],[0,1,1,2])
        self.assertEqual([d["lo52"] for d in (days[197],days[198],days[-2],days[-1])],[0,1,1,2])

    def test_same_stock_shifts_exclude_missing_and_immature(self):
        up = prices([100]*20+[105]*5)
        down = prices([100]*19+[110]+[95]*5)
        rows = {tv:participation(frame) for tv,frame in {
            "up":up,"down":down,"stale":down.iloc[:-1],"ipo":up.iloc[-13:],
        }.items()}
        result = aggregate(rows)
        self.assertEqual(result["history"][-1]["total"], 3)
        self.assertEqual(result["shifts"]["e10"], {"gained":["up"], "lost":["down"], "compared":2})
        self.assertEqual(result["shifts"]["e50"]["compared"], 0)


class RankTests(unittest.TestCase):
    def test_monthly_minimum_alone_and_with_longer_ranks(self):
        from chartview import ChartviewEngine
        engine = ChartviewEngine.__new__(ChartviewEngine)
        filters = {"rs1mon": True}
        self.assertTrue(engine._filter_on(filters))
        self.assertFalse(engine._passes({}, filters))
        self.assertFalse(engine._passes({"rs1m": 79}, filters))
        self.assertTrue(engine._passes({"rs1m": 80}, filters))
        filters.update(rs1mmin=90, rs3mon=True, rs3mmin=60, rskon=True, rskmin=70)
        stock = {"rs1m": 90, "rs3m": 60, "rs": 70}
        self.assertTrue(engine._passes(stock, filters))
        for field in stock:
            self.assertFalse(engine._passes({**stock, field: stock[field]-1}, filters))

    def test_replay_scores_match_each_session_computed_in_isolation(self):
        from chartview import ChartviewEngine
        rng = np.random.default_rng(7)
        series = {str(i): prices(100*np.exp(rng.normal(0,.02,330).cumsum())).iloc[i*17:]
                  for i in range(16)}
        series["late"] = prices([10.]*330).iloc[-25:]
        def db():
            conn = sqlite3.connect(":memory:")
            conn.execute("CREATE TABLE daily(sym TEXT, d TEXT, c REAL, PRIMARY KEY(sym,d))")
            for tv, frame in series.items():
                conn.executemany("INSERT INTO daily VALUES (?,?,?)",
                    [(tv,d.date().isoformat(),v) for d,v in frame.c.items()])
            return conn
        eng = SimpleNamespace(summaries={t:{} for t in series}, lock=RLock(), chart_generation=0,
            market_asof="2029-01-01", open_db=db, read_adjustments=lambda:{}, auto_adjust_on=lambda:False,
            extra_symbols=set(), verified_prices={})
        cache = TrackerRanks()
        for pos in (300, 282, 328, 300):
            day = series["0"].index[pos].date()
            expected = {}
            for tv, frame in series.items():
                history = frame.loc[:str(day)]
                if len(history) < 22:
                    continue
                _, expected[tv] = compute_symbol(history, "NSE:"+tv, "", day, cached_setups={})
            snapshot = SimpleNamespace(summaries=expected, lock=RLock(), market_asof=str(day))
            ChartviewEngine._compute_universe_rs_ratings(snapshot)
            for tv in series:
                rows = cache.history(eng, tv, day, day)
                pair = [expected[tv][k] for k in ("rs3m", "rs1m")] if tv in expected else [None,None]
                self.assertEqual(rows, [[str(day), *pair]] if pd.Timestamp(day) in series[tv].index else [])
            self.assertEqual(cache.get(eng,str(day)),
                {t:(s["rs"],s["rs3m"],s["rs1m"]) for t,s in expected.items()})

    def test_trailing_weights_and_short_history(self):
        closes = [100.] * 253
        closes[0], closes[63], closes[126], closes[189], closes[252] = 25, 50, 80, 125, 100
        self.assertAlmostEqual(weighted_rs(closes, 252), .4*(-.2) + .2*(.25+1+3))
        self.assertEqual(weighted_rs(closes, 63), 1)
        self.assertIsNone(weighted_rs(closes, 62))

    def test_ties_stale_prices_and_independent_short_ranks(self):
        from chartview import ChartviewEngine
        self.assertEqual(rs_ranks({"A": .1, "B": .1, "C": None}), {"A": 50, "B": 50})
        self.assertEqual(rs_ranks({"A": .1}), {})
        stocks = {tv: dict(rs_raw=a, rs_raw_prev=-a, rs3m_raw=b, perf=[None,c], last_day="2026-01-05")
                  for tv,a,b,c in [("A",3,1,2),("B",2,2,1),("C",1,3,3),("IDX:X",4,4,4)]}
        stocks["old"] = dict(stocks["A"], last_day="2026-01-02", rs=99)
        eng = SimpleNamespace(summaries=stocks, lock=RLock(), market_asof="2026-01-05")
        ChartviewEngine._compute_universe_rs_ratings(eng)
        self.assertEqual([stocks["A"][k] for k in ("rs","rs3m","rs1m","rs_chg")], [99,1,50,98])
        self.assertIsNone(stocks["old"]["rs"])
        self.assertNotIn("rs", stocks["IDX:X"])

    def test_replay_adjusts_prices_before_ranking_and_never_uses_future_closes(self):
        dates = pd.bdate_range("2024-01-01", periods=301).strftime("%Y-%m-%d").tolist()
        def db():
            conn = sqlite3.connect(":memory:")
            conn.execute("CREATE TABLE daily(sym TEXT, d TEXT, c REAL, PRIMARY KEY(sym,d))")
            for tv, last, future in [("A",110,5), ("B",100,200), ("old",900,10)]:
                series = [100]*299 + [last,future]
                conn.executemany("INSERT INTO daily VALUES (?,?,?)",
                                 [(tv,d,v) for d,v in zip(dates,series) if tv!="old" or d!=dates[-2]])
            return conn
        adjusted = prices([50]*299+[60,45])
        eng = SimpleNamespace(summaries={t:{"rs":77} for t in ("A","B","C","old","IDX:X")},
            market_asof=dates[-1], chart_generation=0, lock=RLock(), open_db=db,
            read_adjustments=lambda:{}, auto_adjust_on=lambda:False, extra_symbols=set(),
            verified_prices={"C":True}, load_prices_df=Mock(return_value=(adjusted,[])))
        cache = TrackerRanks()
        self.assertEqual(cache.get(eng,dates[-1])["A"][0],77)
        ranks = cache.get(eng,dates[-2])
        self.assertEqual(ranks, {"C":(99,99,99), "A":(50,50,50), "B":(1,1,1)})
        self.assertEqual(cache.get(eng,dates[-3])["A"],(50,50,50))
        eng.load_prices_df.assert_called_once()
        eng.chart_generation += 1
        self.assertEqual(cache.get(eng,dates[-2]),ranks)
        self.assertEqual(eng.load_prices_df.call_count,2)


class GridTests(unittest.TestCase):
    def setUp(self):
        self.frame = prices([100]*8+[130,900,1000])
        self.engine = SimpleNamespace(
            summaries={"NSE:X":{}, "NSE:Y":{}, "IDX:TEST":{}},
            idx_data={"IDX:TEST":dict(name="Test",df=self.frame,n=1,br=[1,1],list="Test")},
            extra_symbols=set(), open_db=lambda: sqlite3.connect(":memory:"),
            read_adjustments=lambda: {}, auto_adjust_on=lambda: False,
            load_prices_df=Mock(return_value=(self.frame, [])))

    def test_uses_only_prices_through_selected_session(self):
        day = "2024-01-11"
        result = grid_frame(self.engine, {"day":day,"symbols":["NSE:X","IDX:TEST"]})
        for chart in result["charts"].values():
            self.assertEqual(chart["last_day"], day)
            for key in ("mem","br","setups"):
                self.assertNotIn(key,chart)
            for tf in "DWMQ":
                bar = chart[tf]["c"][-1]
                self.assertLessEqual(bar[0],day)
                self.assertEqual(bar[2],131)
                self.assertEqual(bar[4],130)
        self.assertEqual(self.engine.load_prices_df.call_args.kwargs["through"], day)

    def test_forward_is_separate_and_includes_the_forming_week_outcome(self):
        body = dict(symbols=["NSE:X"], day="2024-01-11", anchors={"NSE:X":["2024-01-01"]})
        def chart(**options):
            return grid_frame(self.engine, dict(body, **options))["charts"]["NSE:X"]
        original = chart()
        replay = chart(forward=True)
        future = replay.pop("forward")
        self.assertEqual(replay, original)
        self.assertEqual([r[4] for r in future["D"]["c"]], [900, 1000])
        self.assertEqual(future["W"]["c"][0][0], "2024-01-12")
        latest = chart(day="2024-01-15", forward=True)
        self.assertNotIn("forward", latest)
        for tf in "DWMQ":
            count = len(future[tf]["c"])
            for field in ("c", "h", "v", "hd", "hs", "r", "ib"):
                self.assertEqual(len(future[tf][field]), count)
            self.assertEqual(future[tf]["e"]["10"], latest[tf]["e"]["10"][-count:])
            points = future["av"]["2024-01-01"][tf]
            self.assertEqual([p[0] for p in points], [b[0] for b in future[tf]["c"]])
            self.assertEqual(points[-1][1], latest["av"]["2024-01-01"][tf][-1][1])

    def test_missing_history_and_first_trading_day(self):
        self.engine.load_prices_df.side_effect=[(self.frame,[]),(None,[])]
        result = grid_frame(self.engine, {"day":"2024-01-01","symbols":["NSE:X","NSE:Y"]})
        self.assertEqual(list(result["charts"]), ["NSE:X"])
        self.assertEqual(len(result["charts"]["NSE:X"]["D"]["c"]), 1)

    def test_replay_anchor_uses_daily_volume_even_on_partial_bars(self):
        anchor = "2024-01-10"
        self.frame.loc["2024-01-11", ["o","v"]] = [110,300]
        # OHLC4 on Jan 11 is 125. Jan 12's close of 900 must not leak.
        def read(day):
            result = grid_frame(self.engine, {"symbols":["NSE:X"], "day":day,
                                              "anchors":{"NSE:X":[anchor, "2024-01-12"]}})
            return result["charts"]["NSE:X"].get("av", {})

        self.assertFalse(read("2024-01-09"))
        for day, expected in [("2024-01-11",118.75), ("2024-01-10",100), ("2024-01-11",118.75)]:
            data = read(day)
            self.assertEqual(list(data),[anchor])
            for tf in "DWMQ":
                self.assertEqual(data[anchor][tf][-1][1], expected)
        self.assertIn("2024-01-12", read("2024-01-12"))

    def test_peak_and_low_anchor_selection_stops_at_replay_date(self):
        from chartview import ChartviewEngine
        self.frame.loc["2024-01-12", "l"] = 1
        for tf in "WMQ":
            for how, day in [("hi","2024-01-11"),("lo","2024-01-08" if tf=="W" else "2024-01-01")]:
                anchor = ChartviewEngine.query_avwap(self.engine, "NSE:X", tf, "2024-01-08",
                                                     how, through="2024-01-11")
                self.assertEqual(anchor["d"], day)
                self.assertEqual(anchor["rows"]["D"][-1][0], "2024-01-11")

    def test_replay_rejects_invalid_anchors(self):
        for anchors in (["2024-01-10"], {"NSE:Y":[]}, {"NSE:X":["bad"]},
                        {"NSE:X":["2024-01-10"]*5}):
            with self.assertRaises(ValueError):
                grid_frame(self.engine, {"symbols":["NSE:X"], "day":"2024-01-11", "anchors":anchors})

    def test_initial_calendar_and_validation(self):
        result = grid_frame(self.engine, {"symbols":["IDX:TEST"]})
        self.assertEqual(result["dates"], self.frame.index.strftime("%Y-%m-%d").tolist())
        self.assertEqual(result["day"],result["dates"][-1])
        self.assertEqual(result["charts"]["IDX:TEST"]["D"]["c"][-1][4],1000)
        for symbols in ([],["NSE:X"]*10,["NSE:UNKNOWN"]):
            with self.assertRaises(ValueError):
                grid_frame(self.engine, {"symbols":symbols})

    def test_tracker_swing_preview_uses_only_visible_history(self):
        frame = prices(list(range(1,371)))
        frame.iloc[320,1] = 500
        frame.iloc[350,1] = 900
        self.engine.library = MarketLibrary
        self.engine.load_prices_df.return_value = frame, []
        day = frame.index[349].date().isoformat()
        result = grid_frame(self.engine, {"symbols":["NSE:X"],"day":day,"swing_preview":True})
        preview = result["charts"]["NSE:X"]["preview_av"]
        self.assertEqual(preview["d"],frame.index[320].date().isoformat())
        self.assertEqual(preview["rows"]["D"][-1][0],day)
        self.assertEqual(preview["rows"]["W"][-1][1],preview["rows"]["D"][-1][1])
