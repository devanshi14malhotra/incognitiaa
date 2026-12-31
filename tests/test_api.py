import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "backend"))
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)
H = {"x-key": "demo-key"}


def test_document_is_masked():
    text = client.get("/documents/budget", headers=H).json()["text"]
    assert "*****" in text and "50 lakh" not in text


def test_alert_rejects_text():
    body = {"type": "amount", "domain": "localhost", "severity": "low", "action": "masked", "text": "secret"}
    assert client.post("/alerts", json=body, headers=H).status_code == 422


def test_tool_check_is_simulated_by_default():
    r = client.get("/tool-risk?domain=chatgpt.com", headers=H).json()
    assert r["simulated"] is True
