"""Live code paths, exercised with stand-in clients. Nothing here reaches the network."""
import json
from types import SimpleNamespace

import ai
import pytest

PAGE = "https://openai.com/policies/privacy-policy/"


@pytest.fixture
def tavily(monkeypatch):
    calls = []

    class Fake:
        results = [{"url": PAGE, "content": "Policy text"}, {"url": "https://openai.com.evil.example/", "content": "no"}]

        def __init__(self, api_key):
            pass

        def search(self, query, **options):
            calls.append((query, options))
            if isinstance(Fake.results, Exception):
                raise Fake.results
            return {"results": Fake.results}

    monkeypatch.setattr(ai, "TavilyClient", Fake)
    monkeypatch.setenv("TAVILY_MODE", "live")
    monkeypatch.setenv("TAVILY_API_KEY", "fake")
    return SimpleNamespace(calls=calls, fake=Fake)


@pytest.fixture
def nebius(monkeypatch):
    state = SimpleNamespace(reply="", sent=[], options=None)

    def make(**options):
        state.options = options

        def create(**request):
            state.sent.append(request)
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=state.reply))])
        return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))

    monkeypatch.setattr(ai, "OpenAI", make)
    monkeypatch.setenv("NEBIUS_MODE", "live")
    monkeypatch.setenv("NEBIUS_API_KEY", "fake")
    return state


def verdict(url=PAGE, kind="avoid"):
    return json.dumps({"verdict": kind, "reason": "Chats may be used.", "source_url": url})


def test_mock_is_labelled_and_free():
    risk = ai.tool_risk("chatgpt.com")
    assert risk["simulated"] and ai.official(risk["source_url"], ai.VENDORS["chatgpt.com"])
    assert ai.usage()["used"] == 0
    assert ai.tool_risk("localhost")["verdict"] == "unknown"


def test_live_search_is_basic_counted_and_cached(tavily):
    first = ai.tool_risk("chatgpt.com")
    assert first["source_url"] == PAGE and first["simulated"] and first["checked_at"]
    assert ai.tool_risk("chatgpt.com") == first
    assert len(tavily.calls) == 1 and ai.usage()["used"] == 1
    assert tavily.calls[0][1]["search_depth"] == "basic" and tavily.calls[0][1]["include_domains"] == ["openai.com"]
    ai.tool_risk("chatgpt.com", refresh=True)
    assert ai.usage()["used"] == 2


def test_shows_the_sentence_tavily_found_and_skips_forums(tavily):
    tavily.fake.results = [{"url": "https://community.openai.com/t/1", "content": "By default we train on it all, says a stranger."},
                           {"url": PAGE, "content": "# Privacy\n\nWelcome to this page about our privacy work. By default, we do not use business data to train models."}]
    risk = ai.tool_risk("chatgpt.com")
    assert risk["quote"] == "By default, we do not use business data to train models." and risk["source_url"] == PAGE
    assert ai.quote([{"url": PAGE, "content": "<b>train</b> by default improve our models for everyone here."}], ("train",)) == ("", "")


def test_cap_stops_calls(tavily, monkeypatch):
    monkeypatch.setenv("TAVILY_MAX_CALLS", "1")
    ai.tool_risk("chatgpt.com")
    assert ai.tool_risk("claude.ai")["verdict"] == "unknown"
    assert len(tavily.calls) == 1


def test_a_failed_search_is_not_retried(tavily):
    tavily.fake.results = TimeoutError()
    for _ in range(3):
        risk = ai.tool_risk("chatgpt.com")
    assert "unavailable" in risk["reason"] and risk["verdict"] == "unknown" and not risk["simulated"]
    assert len(tavily.calls) == ai.usage()["used"] == 1


def test_no_evidence_means_unknown(tavily, nebius):
    tavily.fake.results = [{"url": "https://blog.example/openai", "content": "gossip"}]
    assert ai.tool_risk("chatgpt.com")["verdict"] == "unknown" and nebius.sent == []


def test_live_verdict_is_cached(tavily, nebius):
    nebius.reply = "```json\n" + verdict() + "\n```"
    risk = ai.tool_risk("chatgpt.com")
    assert (risk["verdict"], risk["source_url"], risk["simulated"]) == ("avoid", PAGE, False)
    ai.tool_risk("chatgpt.com")
    assert len(nebius.sent) == 1 and nebius.options["timeout"] == 30 and nebius.options["max_retries"] == 0


@pytest.mark.parametrize("reply", ["not json", "{}", verdict("https://made-up.example/"), verdict(kind="approved"), verdict(kind="safe")])
def test_bad_model_output_is_never_shown(tavily, nebius, reply):
    nebius.reply = reply
    risk = ai.tool_risk("chatgpt.com")
    assert risk["verdict"] == "unknown" and risk["source_url"] == ""


def test_only_the_company_list_approves(monkeypatch):
    monkeypatch.setenv("APPROVED_DOMAINS", "claude.ai, chatgpt.com")
    assert ai.tool_risk("claude.ai")["verdict"] == ai.tool_risk("chatgpt.com")["verdict"] == "approved"
    assert ai.tool_risk("gemini.google.com")["verdict"] == "caution"


def test_live_jobs_validate_or_say_unavailable(nebius):
    nebius.reply = '{"misses": ["A staffing plan"]}'
    assert ai.check_masked("x") == {"available": True, "misses": ["A staffing plan"], "simulated": False}
    nebius.reply = '{"spans": [{"type": "client", "text": "Acme"}, {"type": "client", "text": "Invented"}]}'
    assert ai.suggest_tags("Acme and Acme")["spans"] == [{"start": 0, "end": 4, "type": "client"}, {"start": 9, "end": 13, "type": "client"}]
    nebius.reply = '{"actions": ["a", "b", "c"]}'
    assert ai.weekly_brief({})["actions"] == ["a", "b", "c"]
    for bad in ('{"actions": ["only one"]}', '{"misses": "text"}', '{"spans": [{"type": "salary", "text": "x"}]}', ""):
        nebius.reply = bad
        results = [ai.weekly_brief({}), ai.check_masked("x"), ai.suggest_tags("x")]
        assert not any(r["available"] or r["simulated"] for r in results)


def test_remediation_sends_only_the_key_type(tavily, nebius):
    page = "https://docs.github.com/en/revoke"
    tavily.fake.results = [{"url": page, "content": "Steps"}]
    nebius.reply = json.dumps({"steps": ["Delete the token"], "source_url": page})
    assert ai.remediation("github")["steps"] == ["Delete the token"]
    assert tavily.calls[0][0] == "how to revoke and replace a leaked github API key"
    ai.remediation("github")
    assert len(tavily.calls) == 1


def test_errors_never_log_content(nebius, capsys):
    nebius.reply = "secret words"
    ai.check_masked("private words")
    logged = "".join(capsys.readouterr())
    assert "check_masked failed" in logged and "words" not in logged
