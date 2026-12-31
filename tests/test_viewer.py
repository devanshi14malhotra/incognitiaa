import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent / "viewer"))
import protected  # noqa: E402


@pytest.mark.skipif(sys.platform != "win32", reason="the protected window needs Windows")
def test_windows_confirms_the_window_is_hidden_from_captures(monkeypatch):
    monkeypatch.setattr(protected, "call", lambda *_a, **_k: [])
    viewer = protected.Viewer()
    try:
        assert viewer.safe
    finally:
        viewer.root.destroy()


def test_nothing_is_revealed_without_protection(monkeypatch):
    calls = []
    monkeypatch.setattr(protected, "protect", lambda _root: False)
    monkeypatch.setattr(protected, "call", lambda *a, **_k: calls.append(a))
    viewer = protected.Viewer.__new__(protected.Viewer)
    viewer.root, viewer.timer, viewer.shown = None, None, {}
    viewer.hint = type("Hint", (), {"set": lambda self, text: setattr(self, "text", text)})()
    viewer.reveal(1)
    assert not calls and not viewer.shown and "nothing is shown" in viewer.hint.text
