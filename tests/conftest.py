import os

import pytest

# set before the app loads .env, so tests can never go live
os.environ.update(NEBIUS_MODE="mock", TAVILY_MODE="mock", DEMO_KEY="demo-key", ADMIN_KEY="test-admin")


@pytest.fixture(autouse=True)
def no_real_clients(monkeypatch):
    import ai

    def blocked(*args, **kwargs):
        raise AssertionError("tests must not call real APIs")

    monkeypatch.setattr(ai, "TavilyClient", blocked)
    monkeypatch.setattr(ai, "OpenAI", blocked)
