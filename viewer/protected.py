"""Protected window: the only place a hidden value is ever shown.

Windows paints this window black in screenshots, screen recordings and screen sharing.
If that protection cannot be confirmed, no document is opened and no value is shown.
Uses only what comes with Python. Run: python viewer/protected.py [document number]
"""
import ctypes
import json
import os
import re
import sys
import tkinter as tk
from ctypes import wintypes
from datetime import datetime
from tkinter import font, ttk
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

SERVER = os.getenv("INCOGNITIAA_URL", "http://localhost:8000").rstrip("/")
STARS = "*****"
BLACK_IN_CAPTURES = 1  # WDA_MONITOR
BG, INK, MUTED, ACCENT, DARK, MARK, WARM = "#fffdf8", "#2b2926", "#5f5b53", "#3d35b0", "#34312d", "#ebe7dc", "#fdf0d5"


def call(path, body=None, key=""):
    request = Request(SERVER + path, json.dumps(body).encode() if body is not None else None,
                      {"x-key": os.getenv("DEMO_KEY") or "demo-key", "x-reveal-key": key, "content-type": "application/json"})
    try:
        with urlopen(request, timeout=5) as reply:
            return json.load(reply)
    except HTTPError as error:
        if error.code == 401:
            raise RuntimeError("That reveal key did not work.") from None
        if error.code == 409:
            raise RuntimeError("This document has a broken secret tag, so all of it is withheld.") from None
        raise RuntimeError("The server did not accept that.") from None
    except (URLError, OSError):
        raise RuntimeError("The server is not answering. Start the backend, then try again.") from None


def protect(root):
    """Asks Windows to hide the window from captures, then checks that it really did."""
    if sys.platform != "win32":
        return False
    user = ctypes.windll.user32
    user.GetAncestor.restype, user.GetAncestor.argtypes = wintypes.HWND, [wintypes.HWND, wintypes.UINT]
    user.SetWindowDisplayAffinity.argtypes = [wintypes.HWND, wintypes.DWORD]
    user.GetWindowDisplayAffinity.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    window, now = user.GetAncestor(root.winfo_id(), 2), wintypes.DWORD(0)
    user.SetWindowDisplayAffinity(window, BLACK_IN_CAPTURES)
    return bool(user.GetWindowDisplayAffinity(window, ctypes.byref(now))) and now.value == BLACK_IN_CAPTURES


class Viewer:
    def __init__(self, wanted=None):
        if sys.platform == "win32":
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        self.root = root = tk.Tk()
        root.title("Incognitiaa protected window")
        root.configure(bg=BG)
        unit = self.unit = root.winfo_fpixels("1i") / 96
        root.geometry(f"{int(860 * unit)}x{int(640 * unit)}")
        root.minsize(int(420 * unit), int(420 * unit))
        root.option_add("*Font", ("Segoe UI", 12))
        self.body = font.Font(family="Segoe UI", size=15)
        self.parts, self.shown, self.timer, self.key, self.name = [], {}, None, "", ""
        root.update()
        self.safe = protect(root)
        self.ask(wanted)
        root.attributes("-topmost", True)  # opens in front of the browser, then behaves normally
        root.after(600, lambda: root.attributes("-topmost", False))
        root.focus_force()

    # ---- First screen
    def ask(self, wanted):
        pad = int(28 * self.unit)
        self.form = form = tk.Frame(self.root, bg=BG, padx=pad, pady=pad)
        form.pack(fill="both", expand=True)
        say = lambda text, **how: tk.Label(form, text=text, bg=BG, fg=how.pop("fg", INK), anchor="w", justify="left", wraplength=int(700 * self.unit), **how).pack(fill="x", pady=(6, 2))
        say("Protected window", font=("Segoe UI Semibold", 20))
        say("Screenshots, recordings and screen sharing show this window as black. Your name is shown across the page, and saved each time you reveal a value.", fg=MUTED)
        self.problem = tk.StringVar()
        if not self.safe:
            say("This computer cannot block screenshots, so documents stay closed here.", fg="#8f1d14")
            return
        try:
            docs = call("/documents")
        except RuntimeError as error:
            say(str(error), fg="#8f1d14")
            return
        entry = dict(relief="solid", bd=1, bg="white", fg=INK)
        say("Your name")
        self.who = tk.Entry(form, **entry)
        self.who.pack(fill="x", ipady=6)
        say("Document")
        self.which = ttk.Combobox(form, state="readonly", values=[d["name"] for d in docs])
        self.which.pack(fill="x", ipady=6)
        if docs:
            self.which.current(next((i for i, d in enumerate(docs) if d["id"] == wanted), 0))
        say("Reveal key (optional, only if you may see hidden values)")
        self.rkey = tk.Entry(form, show="•", **entry)
        self.rkey.pack(fill="x", ipady=6)
        self.go = tk.Button(form, text="Open document", command=lambda: self.open(docs), bg=DARK, fg="white", relief="flat", padx=18, pady=8, cursor="hand2")
        self.go.pack(anchor="w", pady=16)
        tk.Label(form, textvariable=self.problem, bg=BG, fg="#8f1d14", anchor="w").pack(fill="x")
        self.root.bind("<Return>", lambda _e: self.go.invoke())
        self.who.focus()

    def open(self, docs):
        self.name = " ".join(self.who.get().split())[:60]
        if len(self.name) < 2 or self.which.current() < 0:
            return self.problem.set("Enter your name and choose a document.")
        if not protect(self.root):
            return self.problem.set("Screenshot protection stopped working, so the document stays closed.")
        try:
            self.doc = call(f"/documents/{docs[self.which.current()]['id']}")
        except RuntimeError as error:
            return self.problem.set(str(error))
        self.key, self.parts = self.rkey.get(), self.doc["parts"]
        self.root.unbind("<Return>")
        self.form.destroy()
        self.hint = tk.StringVar(value="Hold a hidden value to read it for up to 5 seconds. Each reveal is recorded with your name." if self.key
                                 else "Hidden values need a reveal key. This page has none of them.")
        pad = int(24 * self.unit)
        tk.Label(self.root, text=self.doc["name"], bg=BG, fg=INK, font=("Segoe UI Semibold", 18), anchor="w").pack(fill="x", padx=pad, pady=(pad, 2))
        tk.Label(self.root, textvariable=self.hint, bg=BG, fg=MUTED, anchor="w", justify="left", wraplength=int(760 * self.unit)).pack(fill="x", padx=pad)
        self.page = tk.Canvas(self.root, bg=BG, highlightthickness=0)  # drawn text cannot be selected or copied
        self.page.pack(fill="both", expand=True)
        self.page.bind("<Configure>", lambda _e: self.draw())
        self.page.bind("<MouseWheel>", lambda e: self.page.yview_scroll(-e.delta // 120, "units"))
        for lost in ("<ButtonRelease-1>", "<FocusOut>", "<Unmap>"):
            self.root.bind(lost, lambda _e: self.hide())

    # ---- The page
    def draw(self):
        page, body, unit = self.page, self.body, self.unit
        page.delete("all")
        left, right, line = 24 * unit, page.winfo_width() - 24 * unit, body.metrics("linespace") * 1.45
        x, y, spots = left, 20 * unit, []
        for part in self.parts:
            field = part.get("field")
            pieces = [self.shown.get(field, STARS)] if field else re.findall(r"\n|[^\S\n]+|\S+", part["text"])
            for piece in pieces:
                if piece == "\n":
                    x, y = left, y + line
                    continue
                for bit in self.fit(piece, right - left):
                    width = body.measure(bit) + (16 * unit if field else 0)
                    if x + width > right and x > left:
                        x, y = left, y + line
                        if bit.isspace():
                            continue
                    spots.append((x, y, bit, field, width))
                    x += width
        bottom = max(y + 2 * line, page.winfo_height())
        stamp = f"{self.name}   {datetime.now():%d %b %Y, %H:%M}"
        for row in range(int(bottom / (90 * unit)) + 2):
            for col in range(4):
                page.create_text((col * 330 - (row % 2) * 120) * unit, row * 90 * unit, text=stamp, angle=18, fill=MARK, anchor="w")
        for x, y, bit, field, width in spots:
            if not field:
                page.create_text(x, y, text=bit, font=body, fill=INK, anchor="nw")
                continue
            tag, on = f"f{field}", field in self.shown
            page.create_rectangle(x + 2, y - 2, x + width - 2, y + body.metrics("linespace") + 2, outline=ACCENT, fill=WARM if on else "white", dash=() if on else (3, 2), tags=tag)
            page.create_text(x + 8 * unit, y, text=bit, font=body, fill=INK if on else ACCENT, anchor="nw", tags=tag)
            if self.key:
                page.tag_bind(tag, "<ButtonPress-1>", lambda _e, f=field: self.reveal(f))
                page.tag_bind(tag, "<Enter>", lambda _e: page.configure(cursor="hand2"))
                page.tag_bind(tag, "<Leave>", lambda _e: page.configure(cursor=""))
        page.configure(scrollregion=(0, 0, page.winfo_width(), bottom))

    def fit(self, text, width):
        """Splits a piece that is wider than the page."""
        width -= 16 * self.unit
        while text and self.body.measure(text) > width:
            n = next((n for n in range(len(text), 1, -1) if self.body.measure(text[:n]) <= width), 1)
            yield text[:n]
            text = text[n:]
        if text:
            yield text

    def reveal(self, field):
        self.hide()
        if not protect(self.root):
            return self.hint.set("Screenshot protection stopped working, so nothing is shown.")
        try:
            reply = call(f"/documents/{self.doc['id']}/reveal/{field}", {"viewer_name": self.name}, self.key)
        except RuntimeError as error:
            return self.hint.set(str(error))
        self.shown = {field: reply["value"]}
        self.timer = self.root.after(reply["seconds"] * 1000, self.hide)
        self.draw()

    def hide(self):
        if self.timer:
            self.root.after_cancel(self.timer)
            self.timer = None
        if self.shown:
            self.shown = {}
            self.draw()


if __name__ == "__main__":
    Viewer(int(sys.argv[1]) if sys.argv[1:] and sys.argv[1].isdigit() else None).root.mainloop()
