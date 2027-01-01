"""Reported mistakes, and what the detector learns from them.

An employee says "this isn't a secret" and why, from fixed lists. No text is ever sent. A person in
security reviews each report. Once enough are confirmed, that rule still warns but no longer blocks.
"""
from typing import Literal, get_args

from db import connect

# Rules that match an exact format. A wrong report must never weaken these.
STRICT = Literal["key_format", "login_link", "card", "national_id"]
# Rules that guess from nearby words or a list of names, so they can be wrong.
GUESS = Literal["key_named", "key_spoken", "password_named", "password_spoken", "email", "project", "client", "phone", "amount"]
Rule = STRICT | GUESS
Why = Literal["ordinary_word", "test_value", "public", "other"]
NEEDED = 3  # confirmed mistakes before a rule changes
SHARE = 0.75  # and this much of everything reviewed for it must be a mistake


def add(report):
    with connect() as con:
        return con.execute("INSERT INTO reports(rule, why, domain, team) VALUES(:rule,:why,:domain,:team)", report).lastrowid


def review(report_id, verdict):
    with connect() as con:
        return con.execute("UPDATE reports SET verdict=? WHERE id=?", (verdict, report_id)).rowcount


def reset(rule):
    """Starts a rule again from nothing, so it blocks as it did at first."""
    with connect() as con:
        return con.execute("UPDATE reports SET verdict='cleared' WHERE rule=? AND verdict IN ('mistake','secret')", (rule,)).rowcount


def rules():
    with connect() as con:
        rows = con.execute("SELECT rule, SUM(verdict='open') AS open, SUM(verdict='mistake') AS mistakes, SUM(verdict='secret') AS secrets "
                           "FROM reports GROUP BY rule ORDER BY open DESC, mistakes DESC").fetchall()
    out = []
    for r in map(dict, rows):
        strict = r["rule"] in get_args(STRICT)
        learned = not strict and r["mistakes"] >= NEEDED and r["mistakes"] >= SHARE * (r["mistakes"] + r["secrets"])
        out.append(r | {"strict": strict, "relaxed": learned})
    return out


def relaxed():
    return sorted(r["rule"] for r in rules() if r["relaxed"])


def overview():
    with connect() as con:
        waiting = [dict(r) for r in con.execute("SELECT * FROM reports WHERE verdict='open' ORDER BY id DESC LIMIT 200")]
    return {"waiting": waiting, "rules": rules(), "needed": NEEDED}
