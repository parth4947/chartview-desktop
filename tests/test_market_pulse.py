import sqlite3
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
import pandas as pd

from indicators import compute_symbol
from market_pulse import aggregate, grid_frame, participation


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
        for symbols in ([],["NSE:X"]*10,["NSE:UNKNOWN"]):
            with self.assertRaises(ValueError):
                grid_frame(self.engine, {"symbols":symbols})
