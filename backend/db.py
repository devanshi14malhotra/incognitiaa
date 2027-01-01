"""SQLite storage. Alerts and reports have no column that could hold pasted text or a name."""
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

HERE = Path(__file__).parent
SCHEMA = """
CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY, type TEXT, domain TEXT, severity TEXT, action TEXT,
  reason_code TEXT, team TEXT, status TEXT DEFAULT 'open', created_at TEXT DEFAULT CURRENT_TIMESTAMP, sample INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS documents(id INTEGER PRIMARY KEY, name TEXT, tagged_text TEXT);
CREATE TABLE IF NOT EXISTS reveals(id INTEGER PRIMARY KEY, document_id INTEGER, field INTEGER, viewer_name TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, rule TEXT, why TEXT, domain TEXT, team TEXT, verdict TEXT DEFAULT 'open',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS verdicts(domain TEXT PRIMARY KEY, json TEXT, checked_at TEXT);
CREATE TABLE IF NOT EXISTS tavily_calls(created_at TEXT DEFAULT CURRENT_TIMESTAMP);
"""


@contextmanager
def connect():
    """One transaction: commits on success, rolls back on error, always closes."""
    con = sqlite3.connect(os.getenv("INCOGNITIAA_DB") or HERE / "incognitiaa.db", timeout=10)
    con.row_factory = sqlite3.Row
    try:
        con.executescript(SCHEMA)
        with con:
            yield con
    finally:
        con.close()


def seed():
    """Adds the made-up sample document the first time the app runs."""
    with connect() as con:
        if not con.execute("SELECT 1 FROM documents").fetchone():
            text = (HERE / "documents" / "budget.txt").read_text(encoding="utf-8")
            con.execute("INSERT INTO documents(name, tagged_text) VALUES(?,?)", ("Sample budget (made up)", text))
