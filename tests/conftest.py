import os
import sys
from pathlib import Path

import pytest

# Set before the app loads .env, so tests can never go live or use real keys.
os.environ.update(NEBIUS_MODE="mock", TAVILY_MODE="mock", TAVILY_MAX_CALLS="20", TAVILY_API_KEY="", NEBIUS_API_KEY="",
                  NEBIUS_MODEL="fake-model", APPROVED_DOMAINS="", DEMO_KEY="demo-key", ADMIN_KEY="test-admin",
                  REVEAL_KEY="test-reveal")
sys.path.insert(0, str(Path(__file__).parents[1] / "backend"))


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path):
    """A fresh database per test, and no way to reach the real services."""
    import ai

    def blocked(*args, **kwargs):
        raise AssertionError("tests must not call real APIs")

    monkeypatch.setenv("INCOGNITIAA_DB", str(tmp_path / "test.db"))
    monkeypatch.setattr(ai, "TavilyClient", blocked)
    monkeypatch.setattr(ai, "OpenAI", blocked)
    monkeypatch.setattr(ai, "_failed", set())


@pytest.fixture
def client():
    from fastapi.testclient import TestClient
    from main import app

    with TestClient(app) as c:
        yield c
