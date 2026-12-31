import os
import re
import sqlite3
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field

import ai

HERE = Path(__file__).parent
load_dotenv(HERE / ".env")
app = FastAPI(title="Incognitiaa")


def db():
    con = sqlite3.connect(HERE / "incognitiaa.db")
    con.execute("CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY, type, domain, severity, action, "
                "at DEFAULT CURRENT_TIMESTAMP)")
    return con


def user(x_key: str = Header("")):
    if x_key != os.getenv("DEMO_KEY", "demo-key"):
        raise HTTPException(401)


def admin(x_key: str = Header("")):
    if not os.getenv("ADMIN_KEY") or x_key != os.environ["ADMIN_KEY"]:
        raise HTTPException(401)


class Alert(BaseModel):
    model_config = ConfigDict(extra="forbid")  # no room for pasted text or names
    type: Literal["api_key", "password", "email", "phone", "amount", "client"]
    domain: Literal["chatgpt.com", "claude.ai", "gemini.google.com", "localhost"]
    severity: Literal["low", "medium", "high"]
    action: Literal["masked", "cancelled", "original"]


class Masked(BaseModel):
    masked_text: str = Field(max_length=4000)


@app.get("/tool-risk", dependencies=[Depends(user)])
def tool_risk(domain: str):
    return ai.tool_risk(domain)


@app.get("/usage", dependencies=[Depends(admin)])
def usage():
    return ai.usage()


@app.post("/check-masked", dependencies=[Depends(user)])
def check(body: Masked):
    return ai.check_masked(body.masked_text)


@app.post("/alerts", dependencies=[Depends(user)])
def add_alert(a: Alert):
    with db() as con:
        cur = con.execute("INSERT INTO alerts(type,domain,severity,action) VALUES(?,?,?,?)",
                          (a.type, a.domain, a.severity, a.action))
    return {"id": cur.lastrowid}


@app.get("/alerts", dependencies=[Depends(admin)])
def alerts():
    with db() as con:
        con.row_factory = sqlite3.Row
        return [dict(r) for r in con.execute("SELECT * FROM alerts ORDER BY id DESC LIMIT 100")]


@app.get("/documents/{name}", dependencies=[Depends(user)])
def document(name: Literal["budget"]):
    raw = (HERE / "documents" / f"{name}.txt").read_text(encoding="utf-8")
    masked = re.sub(r"<secret[^>]*>.*?</secret>", "*****", raw, flags=re.S | re.I)
    if re.search(r"</?secret", masked, re.I):
        raise HTTPException(500, "Broken secret tag; document withheld")
    return {"text": masked}


def page(name):
    return lambda: FileResponse(HERE / "static" / f"{name}.html")


for name in ("dashboard", "demo", "viewer"):
    app.get(f"/{name}")(page(name))
