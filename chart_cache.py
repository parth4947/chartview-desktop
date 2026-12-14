"""Disposable, version-local cache of chart arrays. Never a source of prices."""
import json
import sqlite3
import threading
import zlib
from pathlib import Path


class ChartCache:
    """Keep only the latest base chart per symbol. Exclude drawings, setups and RS."""

    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.Lock()
        self.db = None
        self.disabled = False

    def _connect(self):
        if self.db is None:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            db = sqlite3.connect(self.path, timeout=0.25, check_same_thread=False)
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("PRAGMA synchronous=NORMAL")
            db.execute("CREATE TABLE IF NOT EXISTS charts (tv TEXT PRIMARY KEY, revision TEXT, payload BLOB)")
            self.db = db
        return self.db

    @staticmethod
    def revision(prices, tv, adj_sig):
        # The downloader uses INSERT OR REPLACE even on overlap days. Those
        # inserts change rowids. Count also detects flat-bar deletions.
        n, newest, last = prices.execute(
            "SELECT COUNT(*), MAX(rowid), MAX(d) FROM daily WHERE sym=?", (tv,)
        ).fetchone()
        source = prices.execute("SELECT yf, updated FROM symbols WHERE tv=?", (tv,)).fetchone()
        # Bump the first number for changes to the serialized chart format.
        return json.dumps([1, adj_sig, source, n, newest, last])

    def get(self, tv, revision):
        if self.disabled:
            return None
        try:
            with self.lock:
                row = self._connect().execute(
                    "SELECT payload FROM charts WHERE tv=? AND revision=?", (tv, revision)
                ).fetchone()
            if row:
                chart = json.loads(zlib.decompress(row[0]))
                if chart.get("tv") == tv and all(k in chart for k in "DWMQ"):
                    return chart
        except (ValueError, zlib.error, AttributeError):
            pass  # Replace damaged entries from local prices.
        except (sqlite3.Error, OSError):
            self.disabled = True
        return None

    def put(self, tv, revision, chart):
        if self.disabled:
            return
        try:
            blob = zlib.compress(json.dumps(chart, separators=(",", ":")).encode(), 1)
            with self.lock, self._connect() as db:
                db.execute("INSERT OR REPLACE INTO charts VALUES (?,?,?)", (tv, revision, blob))
        except (sqlite3.Error, OSError):
            self.disabled = True
