"""Counts for the dashboard. Groups are counted, people never are."""
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Literal

from db import connect

Domain = Literal["chatgpt.com", "claude.ai", "gemini.google.com", "mail.google.com", "localhost"]
Reason = Literal["writing", "coding", "translation", "analysis", "other", "none"]
Team = Literal["Sales", "Engineering", "HR", "Finance"]
MIN_TEAM = 3  # smaller groups could point at one person
COLUMNS = ("type", "domain", "severity", "action", "reason_code", "team")

SAMPLES = [  # type, domain, severity, action, reason, team, hours ago
    ("client", "chatgpt.com", "high", "masked", "writing", "Sales", 2),
    ("email", "chatgpt.com", "medium", "original", "writing", "Sales", 3),
    ("amount", "gemini.google.com", "low", "original", "analysis", "Finance", 5),
    ("api_key", "claude.ai", "high", "masked", "coding", "Engineering", 20),
    ("password", "chatgpt.com", "high", "cancelled", "coding", "Engineering", 26),
    ("phone", "chatgpt.com", "medium", "masked", "translation", "Sales", 30),
    ("national_id", "gemini.google.com", "high", "cancelled", "none", "HR", 50),
    ("client", "claude.ai", "low", "original", "translation", "Sales", 53),
    ("payment", "chatgpt.com", "high", "masked", "analysis", "Finance", 75),
    ("api_key", "chatgpt.com", "high", "masked", "coding", "Engineering", 98),
    ("project", "gemini.google.com", "low", "masked", "writing", "Engineering", 120),
    ("email", "claude.ai", "medium", "masked", "translation", "Sales", 140),
]


def insert(con, alert, sample=0, created_at=None):
    values = [alert[c] for c in COLUMNS]
    created_at = created_at or f"{datetime.now(timezone.utc):%Y-%m-%d %H:%M:%S}"
    return con.execute(f"INSERT INTO alerts({','.join(COLUMNS)},sample,created_at) VALUES(?,?,?,?,?,?,?,?)",
                       (*values, sample, created_at)).lastrowid


def add_samples():
    """Made-up alerts, marked as samples. Adding them twice does nothing."""
    now = datetime.now(timezone.utc)
    with connect() as con:
        if con.execute("SELECT 1 FROM alerts WHERE sample=1").fetchone():
            return 0
        for *values, hours in reversed(SAMPLES):
            insert(con, dict(zip(COLUMNS, values)), 1, f"{now - timedelta(hours=hours):%Y-%m-%d %H:%M:%S}")
    return len(SAMPLES)


def summary():
    now = datetime.now(timezone.utc)
    days = [f"{now - timedelta(days=n):%Y-%m-%d}" for n in range(6, -1, -1)]
    with connect() as con:
        rows = [dict(r) for r in con.execute("SELECT * FROM alerts WHERE created_at >= ?", (days[0],))]
        urgent = con.execute("SELECT COUNT(*) FROM alerts WHERE status='open' AND "
                             "(severity='high' OR action='original')").fetchone()[0]

    def count(key, keep=lambda n: True):
        return {k: n for k, n in Counter(r[key] for r in rows).most_common() if keep(n)}

    per_day = Counter(r["created_at"][:10] for r in rows)
    needs = count("reason_code")
    needs.pop("none", None)
    return {"total": len(rows), "samples": sum(r["sample"] for r in rows), "today": per_day[days[-1]],
            "needs_action": urgent, "by_severity": count("severity"), "by_type": count("type"), "by_tool": count("domain"),
            "by_action": count("action"), "by_team": count("team", lambda n: n >= MIN_TEAM),
            "unmet_needs": needs, "trend": [{"day": d, "count": per_day[d]} for d in days]}
