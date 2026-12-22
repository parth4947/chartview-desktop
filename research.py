"""Local-only discovery, study notes, and point-in-time chart data for Chartview."""
from contextlib import closing, contextmanager
from datetime import date
import json
import sqlite3

from indicators import compute_symbol, avwap_rows


def at(values, offset):
    return values[-offset] if len(values) >= offset else None


def signals(summary, completed):
    result = {}
    for tf, info in summary["tf"].items():
        offset = 2 if completed and info["f"] else 1
        result[tf] = [at(info[k], offset) for k in ("hd", "hs", "r")] + [
            at(info["r"], offset + 1), bool(info["f"] and offset == 1)]
    return result


def hits(summary):
    fields = ("stage", "pivot", "dist", "note")
    return {sid: {key: hit.get(key) for key in fields}
            for sid, hit in summary.get("setups", {}).items()}


class Research:
    def __init__(self, engine, root):
        self.engine = engine
        self.path = root / "workspace" / ((engine.market or "india") + ".sqlite")

    @contextmanager
    def store(self):
        self.path.parent.mkdir(exist_ok=True)
        with closing(sqlite3.connect(self.path, timeout=5)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("CREATE TABLE IF NOT EXISTS snapshots(day TEXT PRIMARY KEY, data TEXT)")
            db.execute("""CREATE TABLE IF NOT EXISTS entries(
                id INTEGER PRIMARY KEY, tv TEXT, day TEXT, price REAL, setups TEXT, rs INTEGER,
                note TEXT, status TEXT, source TEXT, version INTEGER DEFAULT 1, UNIQUE(tv, day))""")
            yield db

    def capture(self):
        """Only compare observations on different market dates. Preserve same-day updates."""
        eng = self.engine
        with eng.lock:
            day = eng.market_asof
            snap = {tv: {key: h["stage"] for key, h in s.get("setups", {}).items()}
                    for tv, s in eng.summaries.items()
                    if not tv.startswith(("IDX:", "BENCH:")) and s["last_day"] == day}
        if day and snap:
            with self.store() as db:
                db.execute("INSERT OR REPLACE INTO snapshots VALUES (?,?)",
                           (day, json.dumps(snap, separators=(",", ":"))))
                db.execute("DELETE FROM snapshots WHERE day NOT IN (SELECT day FROM snapshots ORDER BY day DESC LIMIT 60)")

    def radar(self, body):
        eng = self.engine
        scope = str(body.get("scope") or "all")
        summaries, title = eng._resolve_setup_scope(scope)
        muted = {k: set(v) for k, v in eng.read_dismissed().items()}
        with self.store() as db:
            prev = db.execute("SELECT * FROM snapshots WHERE day < ? ORDER BY day DESC LIMIT 1",
                              (eng.market_asof,)).fetchone()
        before = json.loads(prev["data"]) if prev else {}
        industries = {}
        for group in eng.idx_data.values():
            if group.get("g") == "ind":
                for tv in group.get("mem", []):
                    industries.setdefault(tv, group["name"])
        rows = []
        for s in summaries:
            tv = s["tv"]
            row = {k: s.get(k) for k in ("tv", "s", "last", "last_day", "chg", "rs", "rs3m", "rs1m",
                                         "rs_chg", "adr20", "tight", "pct_52wh")}
            row["group"] = industries.get(tv) or eng.library.industries.get(tv, "")
            row["tf"] = signals(s, body.get("closed"))
            active = {k: v for k, v in hits(s).items() if tv not in muted.get(k, ())}
            row["hits"] = active
            if tv in before and s["last_day"] == eng.market_asof:
                for sid, h in active.items():
                    h["previous"] = before[tv].get(sid, "new")
            rows.append(row)
        return {"rows": rows, "scope": title, "previous": prev["day"] if prev else None}

    def symbol(self, tv):
        s = self.engine.summaries.get(tv)
        if not s or tv.startswith(("IDX:", "BENCH:")):
            raise ValueError("Choose a stock with local history.")
        return s

    def frame(self, db, tv, day=None):
        self.symbol(tv)
        frame, _ = self.engine.load_prices_df(db, tv, through=day)
        if frame is None or frame.empty:
            raise ValueError("No prices available for this date.")
        return frame

    def replay(self, body):
        tv = body["tv"]
        day = date.fromisoformat(body["day"]).isoformat() if body.get("day") else None
        owner=self.engine.supplement if tv in self.engine.extra_symbols else self.engine
        with closing(owner.open_db()) as db:
            dates = [r[0] for r in db.execute("SELECT d FROM daily WHERE sym=? ORDER BY d", (tv,))]
            if not dates:
                raise ValueError("No stored sessions.")
            frame = self.frame(db, tv, day or dates[max(0, len(dates)-64)])
        cutoff = frame.index[-1].date()
        chart, s = compute_symbol(frame, tv, "", cutoff)
        anchor = body.get("anchor")
        if anchor and anchor in frame.index:
            start = frame.index.get_loc(anchor)
            chart["study_av"] = avwap_rows(frame, start)
            chart["since"] = round(100 * (float(frame["c"].iat[-1]) / float(frame["c"].iloc[start]) - 1), 2)
        return {"chart": chart, "hits": hits(s), "dates": dates if not body.get("step") else None}

    def compare(self, body):
        syms = list(dict.fromkeys(body["symbols"]))[:6]
        data = {}
        with closing(self.engine.open_db()) as db:
            for tv in syms:
                frame = self.frame(db, tv)
                data[tv] = frame["c"]
        eng = self.engine
        benchmark = eng.load_market_bench_df()
        name = eng.bench_name
        if benchmark is None or benchmark.empty:
            benchmark = eng.universe_df
            name = "Equal weight"
        if benchmark is not None and not benchmark.empty:
            data[name] = benchmark["c"]
        return {"series": {tv: [[d.date().isoformat(), float(v)] for d, v in values.iloc[-520:].items()
                               if v > 0] for tv, values in data.items()}}

    def record(self, body):
        note = str(body.get("note", "")).strip()
        status = body.get("status", "Watching")
        if len(note) > 3000 or status not in ("Watching", "Priority", "Passed", "Archived"):
            raise ValueError("Invalid note or status.")
        if body.get("id"):
            with self.store() as db:
                cur = db.execute("""UPDATE entries SET note=?,status=?,version=version+1
                                    WHERE id=? AND version=?""",
                                 (note, status, body["id"], body["version"]))
                if cur.rowcount != 1:
                    raise ValueError("This note changed in another tab. Reopen Journal to reload.")
        else:
            tv = body["tv"]
            day = date.fromisoformat(body["day"]).isoformat()
            s = self.symbol(tv)
            origin = "Replay" if body.get("replay") or day != s["last_day"] else "Review"
            if day != s["last_day"]:
                with closing(self.engine.open_db()) as db:
                    frame = self.frame(db, tv, day)
                _, s = compute_symbol(frame, tv, "", frame.index[-1].date(), need_chart=False)
            if s["last_day"] != day:
                raise ValueError("Choose a trading session.")
            # Use the same dated market rank as Tracker, including for replay notes.
            ranks = self.engine.tracker_ranks.get(self.engine, day).get(tv)
            try:
                with self.store() as db:
                    # Existing observations recorded weighted 12M. Never relabel their values.
                    if "rs_period" not in {c["name"] for c in db.execute("PRAGMA table_info(entries)")}:
                        db.execute("ALTER TABLE entries ADD COLUMN rs_period TEXT DEFAULT '12M'")
                    db.execute("""INSERT INTO entries(tv,day,price,setups,rs,rs_period,note,status,source)
                                  VALUES(?,?,?,?,?,'3M',?,?,?)""",
                               (tv, day, s["last"], json.dumps(hits(s)), ranks[1] if ranks else None, note, status, origin))
            except sqlite3.IntegrityError:
                raise ValueError("Already recorded for that session. Edit it in Journal.") from None
        return {"saved": True}

    def journal(self, body):
        with self.store() as db:
            rows = [dict(row) for row in db.execute("SELECT * FROM entries ORDER BY day DESC, id DESC")]
        for row in rows:
            row["setups"] = json.loads(row["setups"])
        if body.get("notesOnly"):
            return {"rows": rows}
        # Use the current consistently adjusted series for both ends, including
        # the original close. Do not count the signal day's high or low.
        by_tv = {}
        for row in rows:
            by_tv.setdefault(row["tv"], []).append(row)
        with closing(self.engine.open_db()) as db:
            for tv, records in by_tv.items():
                frame, _ = self.engine.load_prices_df(db, tv)
                if frame is None or frame.empty:
                    continue
                for row in records:
                    if row["day"] not in frame.index:
                        continue
                    base = float(frame.loc[row["day"], "c"])
                    if base <= 0:
                        continue
                    def pct(x):
                        return round(100 * (float(x) / base - 1), 2)
                    sub = frame.loc[row["day"]:].iloc[1:]
                    row.update(base=base, age=len(sub), until=frame.index[-1].date().isoformat(),
                               change=pct(sub["c"].iat[-1]) if len(sub) else None,
                               high=pct(sub["h"].max()) if len(sub) else None,
                               low=pct(sub["l"].min()) if len(sub) else None,
                               forward=[pct(sub["c"].iat[n-1]) if len(sub) >= n else None for n in (5, 10, 20)])
        return {"rows": rows}

