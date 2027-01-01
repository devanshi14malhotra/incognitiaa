import html
import io
import os
import re
import secrets
import subprocess
import sys
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from starlette.middleware.trustedhost import TrustedHostMiddleware

HERE = Path(__file__).parent
load_dotenv(HERE / ".env")

import ai  # noqa: E402  (settings must load first)
import insights  # noqa: E402
import reports  # noqa: E402
import tags  # noqa: E402
from db import connect, seed  # noqa: E402


@asynccontextmanager
async def start(_app):
    seed()
    yield


app = FastAPI(title="Incognitiaa", lifespan=start, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])


@app.middleware("http")
async def safe_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.update({
        "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; "
                                   "form-action 'self'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store"})
    return response


@app.exception_handler(RequestValidationError)
async def invalid(_request, error):
    # The default reply repeats the input back, which could be private.
    return JSONResponse({"detail": [{"field": ".".join(map(str, e["loc"][1:])) if e["type"] != "extra_forbidden"
                                     else "unknown field", "problem": e["type"]} for e in error.errors()]}, 422)


def need(header, setting, default):
    """Demo keys only: this is not real authentication."""
    def check(request: Request):
        expected = os.getenv(setting) or default
        if not secrets.compare_digest(request.headers.get(header, "").encode(), expected.encode()):
            raise HTTPException(401, "Wrong or missing key")
    return Depends(check)


user = need("x-key", "DEMO_KEY", "demo-key")
admin = need("x-admin-key", "ADMIN_KEY", "admin-demo")
revealer = need("x-reveal-key", "REVEAL_KEY", "reveal-demo")


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Alert(Body):  # fixed lists only: no room for pasted text or names
    type: tags.SecretType
    domain: insights.Domain
    severity: Literal["low", "medium", "high"]
    action: Literal["masked", "cancelled", "original"]
    reason_code: insights.Reason = "none"
    team: insights.Team


class Report(Body):  # "this isn't a secret": which rule was wrong and why, never the text
    rule: reports.Rule
    why: reports.Why
    domain: insights.Domain
    team: insights.Team


class Review(Body):
    verdict: Literal["mistake", "secret", "open"]


class RuleName(Body):
    rule: reports.Rule


class Status(Body):
    status: Literal["open", "done"]


class Masked(Body):
    masked_text: str = Field(min_length=1, max_length=4000)


class Draft(Body):
    text: str = Field(min_length=1, max_length=20000)


class Document(Body):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    tagged_text: str = Field(min_length=1, max_length=40000)


class Viewer(Body):
    viewer_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]


class Tool(Body):
    domain: insights.Domain


@app.get("/health")
def health():
    return {"ok": True, "tavily": ai.mode("TAVILY"), "nebius": ai.mode("NEBIUS")}


@app.get("/tool-risk", dependencies=[user])
def tool_risk(domain: insights.Domain):
    return ai.tool_risk(domain) | {"relaxed": reports.relaxed()}  # the extension learns what security confirmed


@app.post("/tool-risk/refresh", dependencies=[admin])
def refresh_tool_risk(body: Tool):
    return ai.tool_risk(body.domain, refresh=True)


@app.post("/check-masked", dependencies=[user])
def check_masked(body: Masked):
    return ai.check_masked(body.masked_text)


@app.post("/alerts", dependencies=[user])
def add_alert(a: Alert):
    with connect() as con:
        return {"id": insights.insert(con, a.model_dump())}


@app.get("/alerts", dependencies=[admin])
def alerts():
    with connect() as con:
        return [dict(r) for r in con.execute("SELECT * FROM alerts ORDER BY id DESC LIMIT 500")]


@app.patch("/alerts/{alert_id}", dependencies=[admin])
def set_status(alert_id: int, body: Status):
    with connect() as con:
        if not con.execute("UPDATE alerts SET status=? WHERE id=?", (body.status, alert_id)).rowcount:
            raise HTTPException(404, "No such alert")
    return {"id": alert_id, "status": body.status}


@app.post("/reports", dependencies=[user])
def add_report(body: Report):
    return {"id": reports.add(body.model_dump())}


@app.get("/reports", dependencies=[admin])
def get_reports():
    return reports.overview()


@app.patch("/reports/{report_id}", dependencies=[admin])
def review_report(report_id: int, body: Review):
    if not reports.review(report_id, body.verdict):
        raise HTTPException(404, "No such report")
    return reports.overview()


@app.post("/reports/reset", dependencies=[admin])
def reset_rule(body: RuleName):
    reports.reset(body.rule)
    return reports.overview()


@app.post("/samples", dependencies=[admin])
def add_samples():
    return {"added": insights.add_samples()}


@app.delete("/samples", dependencies=[admin])
def remove_samples():
    with connect() as con:
        return {"removed": con.execute("DELETE FROM alerts WHERE sample=1").rowcount}


@app.get("/insights", dependencies=[admin])
def get_insights():
    return insights.summary()


@app.post("/insights/brief", dependencies=[admin])
def brief():
    return ai.weekly_brief(insights.summary())


@app.get("/usage", dependencies=[admin])
def usage():
    return ai.usage()


@app.get("/remediation", dependencies=[admin])
def remediation(issuer: Literal["openai", "github", "aws", "tavily"]):
    return ai.remediation(issuer)


@app.get("/documents", dependencies=[user])
def documents():
    with connect() as con:
        return [dict(r) for r in con.execute("SELECT id, name FROM documents ORDER BY id")]


@app.post("/documents/suggest-tags", dependencies=[admin])
def suggest_tags(body: Draft):
    return ai.suggest_tags(body.text)


FILE_LIMIT = 5_000_000


def word_text(data):
    """The words in a .docx file: paragraphs, table cells, tabs and line breaks."""
    with zipfile.ZipFile(io.BytesIO(data)) as doc:
        with doc.open("word/document.xml") as part:
            xml = part.read(4 * FILE_LIMIT + 1)  # never unpack more than this
    if len(xml) > 4 * FILE_LIMIT:
        raise ValueError("too big")
    xml = re.sub(r"<w:tab/>|<w:tab [^>]*>", "\t", re.sub(r"</w:p>|<w:br[ /][^>]*>|<w:cr/>", "\n", xml.decode("utf-8")))
    return html.unescape("".join(m[1] or m[2] for m in re.finditer(r"<w:t(?: [^>]*)?>([^<]*)</w:t>|([\n\t])", xml))).strip()


@app.post("/documents/read", dependencies=[admin])
async def read_file(request: Request):
    """Turns a Word or text file into text for review. Nothing is saved here."""
    data = b""
    async for chunk in request.stream():
        data += chunk
        if len(data) > FILE_LIMIT:
            raise HTTPException(413, "That file is too big. The limit is 5 MB.")
    try:
        text = word_text(data) if data.startswith(b"PK") else data.decode("utf-8-sig")
    except (KeyError, ValueError, zipfile.BadZipFile):  # ValueError covers text that is not UTF-8
        raise HTTPException(415, "Only Word (.docx) and plain text files can be read.")
    if "\0" in text or data.startswith(b"%PDF"):
        raise HTTPException(415, "Only Word (.docx) and plain text files can be read.")
    if not text.strip():
        raise HTTPException(422, "No text was found in that file.")
    if len(text) > 20000:
        raise HTTPException(413, "That file has more than 20,000 characters. Try a shorter one.")
    return {"text": text.replace("\r\n", "\n")}


@app.post("/documents/{document_id}/window", dependencies=[user])
def open_window(document_id: int, request: Request):
    """Demo only: the reader and the server share one computer, so the server can start the window."""
    load(document_id)
    if sys.platform != "win32":
        raise HTTPException(501, "The protected window needs Windows.")
    subprocess.Popen([sys.executable, str(HERE.parent / "viewer" / "protected.py"), str(document_id)],
                     env=os.environ | {"INCOGNITIAA_URL": str(request.base_url)},
                     creationflags=subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP)
    return {"opened": True}


@app.post("/documents", dependencies=[admin])
def add_document(body: Document):
    try:
        tags.parse(body.tagged_text)
    except tags.BrokenTags as error:
        raise HTTPException(422, str(error))
    with connect() as con:
        cur = con.execute("INSERT INTO documents(name, tagged_text) VALUES(?,?)", (body.name, body.tagged_text))
        return {"id": cur.lastrowid}


def load(document_id):
    with connect() as con:
        row = con.execute("SELECT * FROM documents WHERE id=?", (document_id,)).fetchone()
    if not row:
        raise HTTPException(404, "No such document")
    return row


@app.get("/documents/{document_id}", dependencies=[user])
def document(document_id: int):
    row = load(document_id)
    try:
        parts = tags.masked(row["tagged_text"])
    except tags.BrokenTags:
        raise HTTPException(409, "This document has a broken secret tag, so all of it is withheld")
    return {"id": row["id"], "name": row["name"], "parts": parts,
            "masked_text": "".join(p.get("text", tags.STARS) for p in parts),
            "field_ids": [p["field"] for p in parts if "field" in p]}


@app.post("/documents/{document_id}/reveal/{field}", dependencies=[revealer])
def reveal(document_id: int, field: int, body: Viewer):
    try:
        value = tags.value(load(document_id)["tagged_text"], field)
    except tags.BrokenTags:
        raise HTTPException(409, "This document has a broken secret tag, so all of it is withheld")
    if value is None:
        raise HTTPException(404, "No such field")
    with connect() as con:  # logged before the value leaves
        con.execute("INSERT INTO reveals(document_id, field, viewer_name) VALUES(?,?,?)",
                    (document_id, field, body.viewer_name))
    return {"value": value, "seconds": 5}


@app.get("/reveals", dependencies=[admin])
def reveals():
    with connect() as con:
        return [dict(r) for r in con.execute(
            "SELECT r.*, d.name AS document FROM reveals r LEFT JOIN documents d ON d.id=r.document_id "
            "ORDER BY r.id DESC LIMIT 100")]


@app.get("/")
def home():
    return RedirectResponse("/dashboard")


def page(name):
    return lambda: FileResponse(HERE / "static" / f"{name}.html")


for _name in ("dashboard", "alerts-page", "documents-page", "practice", "settings", "viewer"):
    app.get(f"/{_name}")(page(_name))
app.mount("/static", StaticFiles(directory=HERE / "static"))
