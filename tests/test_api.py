import pytest

USER, ADMIN, REVEAL = {"x-key": "demo-key"}, {"x-admin-key": "test-admin"}, {"x-reveal-key": "test-reveal"}
ALERT = {"type": "client", "domain": "chatgpt.com", "severity": "high", "action": "masked",
         "reason_code": "writing", "team": "Sales"}


def post_alert(client, **changes):
    return client.post("/alerts", json=ALERT | changes, headers=USER)


def test_alert_round_trip_and_status(client):
    alert_id = post_alert(client).json()["id"]
    row = client.get("/alerts", headers=ADMIN).json()[0]
    assert {k: row[k] for k in ALERT} == ALERT and row["status"] == "open" and row["created_at"]
    assert client.patch(f"/alerts/{alert_id}", json={"status": "done"}, headers=ADMIN).status_code == 200
    assert client.get("/alerts", headers=ADMIN).json()[0]["status"] == "done"
    assert client.patch("/alerts/999", json={"status": "done"}, headers=ADMIN).status_code == 404


@pytest.mark.parametrize("change", [{"text": "private words"}, {"team": "Priya"}, {"type": "private words"},
                                    {"domain": "evil.example"}, {"reason_code": "private words"}])
def test_alert_rejects_anything_outside_the_lists(client, change):
    reply = post_alert(client, **change)
    assert reply.status_code == 422
    assert "private words" not in reply.text and "Priya" not in reply.text
    assert client.get("/alerts", headers=ADMIN).json() == []


@pytest.mark.parametrize("method,path", [
    ("get", "/reports"), ("post", "/reports"), ("patch", "/reports/1"), ("post", "/reports/reset"), ("get", "/alerts"), ("get", "/insights"), ("get", "/usage"), ("get", "/reveals"), ("post", "/samples"),
    ("delete", "/samples"), ("post", "/documents"), ("post", "/documents/suggest-tags"), ("post", "/documents/read"), ("post", "/insights/brief"),
    ("get", "/remediation?issuer=aws"), ("post", "/tool-risk/refresh"), ("get", "/documents"), ("get", "/documents/1"),
    ("get", "/tool-risk?domain=claude.ai"), ("post", "/alerts"), ("post", "/check-masked"), ("post", "/documents/1/reveal/1")])
def test_every_private_route_needs_the_right_key(client, method, path):
    for headers in ({}, {"x-key": "no", "x-admin-key": "no", "x-reveal-key": "no"}):
        assert getattr(client, method)(path, headers=headers).status_code == 401


def test_the_demo_key_is_not_an_admin_or_reveal_key(client):
    assert client.get("/alerts", headers={"x-key": "demo-key", "x-admin-key": "demo-key"}).status_code == 401
    assert client.post("/documents/1/reveal/1", json={"viewer_name": "Test"}, headers=USER | ADMIN).status_code == 401


REPORT = {"rule": "password_named", "why": "ordinary_word", "domain": "chatgpt.com", "team": "Sales"}


def report_and_review(client, rule, verdict, times=1):
    for _ in range(times):
        n = client.post("/reports", json=REPORT | {"rule": rule}, headers=USER).json()["id"]
        reply = client.patch(f"/reports/{n}", json={"verdict": verdict}, headers=ADMIN)
    return reply.json()


def learned(client):
    return client.get("/tool-risk?domain=localhost", headers=USER).json()["relaxed"]


def test_a_report_waits_for_review_and_holds_no_text(client):
    assert client.post("/reports", json=REPORT, headers=USER).status_code == 200
    (row,) = client.get("/reports", headers=ADMIN).json()["waiting"]
    assert {k: row[k] for k in REPORT} == REPORT and set(row) == {"id", "created_at", "verdict", *REPORT}
    for change in ({"text": "private words"}, {"why": "private words"}, {"rule": "private words"}, {"team": "Priya"}):
        reply = client.post("/reports", json=REPORT | change, headers=USER)
        assert reply.status_code == 422 and "private words" not in reply.text and "Priya" not in reply.text
    assert client.patch("/reports/999", json={"verdict": "mistake"}, headers=ADMIN).status_code == 404


def test_reports_alone_never_change_a_rule(client):
    for _ in range(20):
        client.post("/reports", json=REPORT, headers=USER)
    assert learned(client) == []


def test_a_rule_learns_after_three_confirmed_mistakes_and_can_be_reset(client):
    report_and_review(client, "password_named", "mistake", 2)
    assert learned(client) == []
    report_and_review(client, "password_named", "mistake")
    assert learned(client) == ["password_named"]
    report_and_review(client, "password_named", "secret", 2)  # now right too often to relax
    assert learned(client) == []
    client.post("/reports/reset", json={"rule": "password_named"}, headers=ADMIN)
    report_and_review(client, "password_named", "mistake", 3)
    assert learned(client) == ["password_named"]
    client.post("/reports/reset", json={"rule": "password_named"}, headers=ADMIN)
    assert learned(client) == []


@pytest.mark.parametrize("rule", ["key_format", "login_link", "card", "national_id"])
def test_exact_formats_are_never_weakened(client, rule):
    report_and_review(client, rule, "mistake", 5)
    assert learned(client) == []


def test_insights_hide_small_teams_and_count_needs(client):
    for _ in range(3):
        post_alert(client)
    post_alert(client, team="HR", reason_code="none", severity="low", action="original")
    post_alert(client, team="HR", reason_code="coding", severity="low")
    data = client.get("/insights", headers=ADMIN).json()
    assert data["by_team"] == {"Sales": 3}
    assert data["unmet_needs"] == {"writing": 3, "coding": 1}
    assert data["needs_action"] == 4 and data["total"] == data["today"] == 5
    assert len(data["trend"]) == 7


def test_samples_are_labelled_added_once_and_removable(client):
    post_alert(client)
    assert client.post("/samples", headers=ADMIN).json()["added"] == 12
    assert client.post("/samples", headers=ADMIN).json()["added"] == 0
    assert client.delete("/samples", headers=ADMIN).json()["removed"] == 12
    assert [a["sample"] for a in client.get("/alerts", headers=ADMIN).json()] == [0]


def test_document_is_masked_and_reveal_is_logged(client):
    doc = client.get("/documents/1", headers=USER)
    assert "*****" in doc.json()["masked_text"] and doc.json()["field_ids"] == [1, 2, 3]
    for secret in ("Acme", "50 lakh", "priya"):
        assert secret not in doc.text
    shown = client.post("/documents/1/reveal/2", json={"viewer_name": "Test Viewer"}, headers=REVEAL).json()
    assert shown == {"value": "₹50 lakh", "seconds": 5}
    log = client.get("/reveals", headers=ADMIN)
    assert log.json()[0]["viewer_name"] == "Test Viewer" and log.json()[0]["field"] == 2 and "50 lakh" not in log.text
    for bad in (0, 4, -1):
        assert client.post(f"/documents/1/reveal/{bad}", json={"viewer_name": "Test"}, headers=REVEAL).status_code == 404
    assert client.post("/documents/1/reveal/1", json={"viewer_name": " "}, headers=REVEAL).status_code == 422
    assert len(client.get("/reveals", headers=ADMIN).json()) == 1


BROKEN = ['<secret type="amount">₹5', '₹5</secret>', '<secret>₹5</secret>', '<secret type="salary">₹5</secret>',
          '<secret type="amount">a <secret type="client">b</secret></secret>', '<SECRET type="amount">₹5</SECRET>',
          '<secret type="amount"></secret>', '< secret type="amount">₹5</ secret>', 'x </secret', "<secret type='amount'>₹5</secret>"]


@pytest.mark.parametrize("text", BROKEN)
def test_broken_tags_withhold_the_whole_document(client, text):
    assert client.post("/documents", json={"name": "Bad", "tagged_text": text}, headers=ADMIN).status_code == 422
    from db import connect
    with connect() as con:  # as if it had been damaged after saving
        n = con.execute("INSERT INTO documents(name, tagged_text) VALUES('Bad', ?)", ("Hello " + text,)).lastrowid
    for reply in (client.get(f"/documents/{n}", headers=USER),
                  client.post(f"/documents/{n}/reveal/1", json={"viewer_name": "Test"}, headers=REVEAL)):
        assert reply.status_code == 409 and "₹5" not in reply.text and "Hello" not in reply.text


def test_suggest_then_save_then_view(client):
    text = "🙂 Globex pays ₹20 lakh to Project Teal. Mail sam@globex.example"
    reply = client.post("/documents/suggest-tags", json={"text": text}, headers=ADMIN).json()
    assert reply["simulated"] and [(s["type"], text[s["start"]:s["end"]]) for s in reply["spans"]] == [
        ("client", "Globex"), ("amount", "₹20 lakh"), ("project", "Project Teal"), ("email", "sam@globex.example")]
    tagged = '<secret type="client">Globex</secret> & <b>friends</b>'
    n = client.post("/documents", json={"name": "Deal", "tagged_text": tagged}, headers=ADMIN).json()["id"]
    assert client.get(f"/documents/{n}", headers=USER).json()["masked_text"] == "***** & <b>friends</b>"


def test_pages_load_with_safe_headers(client):
    for path in ("/dashboard", "/alerts-page", "/documents-page", "/practice", "/settings", "/viewer", "/"):
        reply = client.get(path)
        assert reply.status_code == 200 and "script-src" not in reply.headers["content-security-policy"]
        assert "<script>" not in reply.text and "style=" not in reply.text, path  # the policy blocks inline code
    assert client.get("/health", headers={"host": "evil.example"}).status_code == 400


def test_check_masked_limit(client):
    assert client.post("/check-masked", json={"masked_text": "[CLIENT_1]"}, headers=USER).json() == {
        "available": True, "misses": [], "simulated": True}
    assert client.post("/check-masked", json={"masked_text": "a" * 4001}, headers=USER).status_code == 422


def docx(xml):
    import io
    import zipfile
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("word/document.xml", xml)
    return out.getvalue()


def test_read_word_and_text_files(client):
    word = docx('<w:p><w:r><w:t xml:space="preserve">Key: </w:t></w:r><w:r><w:t>sk-a&amp;b</w:t></w:r></w:p><w:p><w:r><w:t>One</w:t><w:tab/><w:t>Two</w:t></w:r></w:p>')
    read = lambda data: client.post("/documents/read", content=data, headers=ADMIN)
    assert read(word).json() == {"text": "Key: sk-a&b\nOne\tTwo"}
    assert read("Fee ₹5\r\nEnd".encode()).json() == {"text": "Fee ₹5\nEnd"}
    for data, status in ((b"%PDF-1.7", 415), (b"\xff\xfe\x00", 415), (b"PK broken", 415), (docx("<w:p/>"), 422), (b"a" * 20001, 413),
                         (b"a" * 5_000_001, 413), (docx("a" * 20_000_002), 415)):
        assert read(data).status_code == status


def test_document_suggestions_find_logins(client):
    text = "API key: sk-test1234567890abcdef. Server password is Winter#2027, card 4111 1111 1111 1111"
    spans = client.post("/documents/suggest-tags", json={"text": text}, headers=ADMIN).json()["spans"]
    assert [(s["type"], text[s["start"]:s["end"]]) for s in spans] == [
        ("api_key", "sk-test1234567890abcdef"), ("password", "Winter#2027"), ("payment", "4111 1111 1111 1111")]


def test_window_opens_only_for_a_real_document(client, monkeypatch):
    import main
    started = []
    monkeypatch.setattr(main.subprocess, "Popen", lambda args, **_: started.append(args))
    monkeypatch.setattr(main.sys, "platform", "win32")
    monkeypatch.setattr(main.subprocess, "CREATE_NO_WINDOW", 0, raising=False)
    monkeypatch.setattr(main.subprocess, "CREATE_NEW_PROCESS_GROUP", 0, raising=False)
    assert client.post("/documents/999/window", headers=USER).status_code == 404
    assert client.post("/documents/1/window").status_code == 401 and not started
    assert client.post("/documents/1/window", headers=USER).json() == {"opened": True} and started[0][-1] == "1"


def test_sample_word_file_gives_up_all_nine_secrets(client):
    from pathlib import Path
    data = (Path(__file__).parent.parent / "samples" / "project-handover.docx").read_bytes()
    text = client.post("/documents/read", content=data, headers=ADMIN).json()["text"]
    spans = client.post("/documents/suggest-tags", json={"text": text}, headers=ADMIN).json()["spans"]
    assert sorted(s["type"] for s in spans) == ["amount", "api_key", "client", "email", "email", "password", "phone", "phone", "project"]
