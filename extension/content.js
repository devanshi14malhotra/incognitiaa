// Holds a paste or drop that looks private and asks what to do. The original text stays in
// this page's memory only, and is dropped when the dialog closes.
(() => {
  globalThis.incognitiaaStop?.(); // never run twice in one page
  const { scan, mainType } = globalThis.incognitiaaDetector;
  const domain = location.hostname;
  let settings = incognitiaaSettings.defaults;
  let close = null; // closes the open dialog

  const showState = () => { if (domain === "localhost") document.documentElement.dataset.incognitiaa = settings.enabled ? "on" : "off"; };
  const load = () => incognitiaaSettings.load().then((s) => { settings = s; showState(); }).catch(() => {});
  load();
  chrome.storage.onChanged.addListener((_changes, area) => { if (area === "local") load(); });

  const NAMES = { api_key: "an API key", password: "a password", payment: "a card number", national_id: "a government ID", client: "a client name",
    project: "a project name", email: "an email address", phone: "a phone number", amount: "a money amount" };
  const LEVELS = { high: "▲ High risk", medium: "◆ Medium risk", low: "● Low risk" };
  const VERDICTS = { approved: "✓ Approved", caution: "⚠ Use with caution", avoid: "✕ Avoid", unknown: "? Unknown" };
  const NEEDS = { writing: "Writing", coding: "Coding", translation: "Translation", analysis: "Analysis", other: "Something else" };
  const CHECK_LIMIT = 4000; // the server accepts no more than this

  function textOf(data) {
    const plain = data?.getData("text/plain");
    if (plain) return plain;
    const html = data?.getData("text/html");
    return html ? new DOMParser().parseFromString(html, "text/html").body.textContent : "";
  }

  function intercept(event, data) {
    if (!chrome.runtime?.id) return globalThis.incognitiaaStop(); // the extension was reloaded: its new copy takes over
    if (!settings.enabled || !event.isTrusted) return;
    const text = textOf(data);
    if (!text) return;
    let result;
    try { result = scan(text, settings); } catch { result = null; }
    if (result && !result.severity) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    warn(text, result, remember(event));
  }
  const onPaste = (e) => intercept(e, e.clipboardData), onDrop = (e) => intercept(e, e.dataTransfer);
  addEventListener("paste", onPaste, true);
  addEventListener("drop", onDrop, true);
  globalThis.incognitiaaStop = () => { close?.(); removeEventListener("paste", onPaste, true); removeEventListener("drop", onDrop, true); };

  // Notes where the text was going, so it can be put there after the dialog closes.
  function remember(event) {
    const path = event.composedPath();
    const box = path.find((n) => n instanceof HTMLTextAreaElement || n instanceof HTMLInputElement) || path.findLast((n) => n.isContentEditable) || document.activeElement;
    let range = null;
    if (box?.isContentEditable) {
      const chosen = getSelection();
      range = event.type === "drop" ? document.caretRangeFromPoint(event.clientX, event.clientY) : chosen.rangeCount ? chosen.getRangeAt(0).cloneRange() : null;
    }
    return { box, range };
  }

  const read = (box) => box.value ?? box.textContent;
  function insert({ box, range }, text) {
    if (!box?.isConnected || (box.value === undefined && !box.isContentEditable)) return false;
    box.focus();
    if (range?.startContainer.isConnected) { getSelection().removeAllRanges(); getSelection().addRange(range); }
    const before = read(box);
    return document.execCommand("insertText", false, text) && read(box) !== before;
  }

  async function send(msg) { // null when the server or the extension cannot be reached
    try { return await chrome.runtime.sendMessage(msg); } catch { return null; }
  }

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(Boolean));
    return node;
  }

  function mount() {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "closed" });
    const css = new CSSStyleSheet();
    css.replaceSync(STYLE);
    root.adoptedStyleSheets = [css];
    document.documentElement.append(host);
    return { host, root };
  }

  function toast(text, bad, extra) {
    const { host, root } = mount();
    root.append(el("div", { className: `toast ${bad ? "bad" : ""}`, role: "status" }, el("span", { textContent: text }), extra));
    setTimeout(() => host.remove(), extra ? 30000 : 6000);
    return host;
  }

  // `result` is null when the checker itself failed.
  function warn(original, result, place) {
    close?.();
    const { host, root } = mount();
    // Keep key presses and pastes in the dialog away from the page's own shortcuts.
    for (const type of ["keydown", "keyup", "keypress", "input"]) host.addEventListener(type, (e) => e.stopPropagation());

    let reason = "none", done = false;
    const dialog = el("dialog");
    dialog.setAttribute("aria-labelledby", "title");
    const button = (text, onclick, className = "") => el("button", { type: "button", textContent: text, onclick, className });

    close = () => { done = true; close = null; host.remove(); original = ""; };
    dialog.addEventListener("cancel", (e) => { e.preventDefault(); finish("cancelled"); }); // Esc

    async function finish(action) {
      if (done) return;
      const text = action === "masked" ? result.safe : action === "original" ? original : null;
      close();
      const pasted = text === null || insert(place, text);
      if (!pasted) offerCopy(action, text);
      if (!result) return;
      const saved = await send({ kind: "alert", body: { type: mainType(result.findings), domain, severity: result.severity, action, reason_code: reason } });
      if (!pasted) return;
      const what = { masked: "Safer version pasted.", original: "Original pasted.", cancelled: "Nothing was pasted." }[action];
      toast(`${what} ${saved ? "Security was told the type of risk, not the text." : "The alert was not sent."}`, !saved);
    }

    function offerCopy(action, text) {
      if (action !== "masked") { toast("This page did not accept the text. Paste it again to retry.", true); return; }
      const copy = button("Copy safer version", async () => {
        try { await navigator.clipboard.writeText(text); shown.remove(); toast("Copied. Paste it where you need it."); } catch { copy.textContent = "Copying was blocked"; }
      });
      const shown = toast("This page did not accept the text.", true, copy);
    }

    if (!result) {
      dialog.append(el("h2", { id: "title", textContent: "We could not check this text" }),
        el("p", { textContent: "Look through it yourself before you share it. It has not been pasted." }),
        el("div", { className: "actions" }, button("Don't paste", () => finish("cancelled"), "main"), button("I checked it, paste", () => finish("original"))));
      root.append(dialog);
      return dialog.showModal();
    }

    const found = [...new Set(result.findings.map((f) => NAMES[f.type]))];
    const tool = el("p", { className: "tool", textContent: "Checking this tool's data policy…" });
    tool.setAttribute("role", "status");

    const chips = el("div", { className: "chips" });
    for (const [code, name] of Object.entries(NEEDS)) {
      const chip = button(name, () => {
        reason = reason === code ? "none" : code;
        for (const c of chips.children) c.setAttribute("aria-pressed", String(c === chip && reason === code));
      });
      chip.setAttribute("aria-pressed", "false");
      chips.append(chip);
    }

    const cut = result.safe.slice(0, CHECK_LIMIT);
    const answer = el("p");
    answer.setAttribute("role", "status");
    const agree = button("I agree, send this text", async () => {
      agree.disabled = true;
      answer.textContent = "Checking…";
      const r = await send({ kind: "check", text: cut });
      agree.disabled = false;
      answer.textContent = !r?.available ? "The second check is unavailable right now."
        : r.simulated ? "Simulated: no real check was done."
        : r.misses.length ? `This may still be private: ${r.misses.join("; ")}` : "Nothing more was found. This is not a guarantee.";
    });
    const cloud = el("details", {}, el("summary", { textContent: "Get a second check for missed secrets" }),
      el("p", { textContent: `This exact text will go to our server and the Nebius AI model${cut.length < result.safe.length ? ` (first ${CHECK_LIMIT} characters only)` : ""}:` }),
      el("pre", { textContent: cut, tabIndex: 0 }), agree, answer);

    dialog.append(
      el("span", { className: `level ${result.severity}`, textContent: LEVELS[result.severity] }),
      el("h2", { id: "title", textContent: "This has private information" }),
      el("p", { textContent: `We found ${new Intl.ListFormat("en").format(found)}. ${result.reason}` }),
      el("h3", { textContent: "Safer version" }), el("pre", { textContent: result.safe, tabIndex: 0 }), tool,
      el("h3", { textContent: "What did you need help with? (optional)" }), chips,
      el("div", { className: "actions" }, button("Paste a safer version", () => finish("masked"), "main"),
        result.severity !== "high" && button("Paste original", () => finish("original")), button("Don't paste", () => finish("cancelled"))),
      cloud,
      el("details", {}, el("summary", { textContent: "Why am I seeing this?" }),
        el("p", { textContent: "Incognitiaa checked this text on your device. Your original text is not stored or sent. Security sees only the type of risk, this tool, your team and what you chose. Rules can miss things, so read the safer version first." })));
    root.append(dialog);
    dialog.showModal();
    dialog.querySelector(".main").focus();
    dialog.scrollTop = 0;

    send({ kind: "risk", domain }).then((r) => {
      if (!r) return (tool.textContent = "This tool: ? Unknown. The server could not be reached. Your text is still protected here.");
      tool.replaceChildren(r.simulated ? el("span", { className: "sim", textContent: "Simulated" }) : "", `This tool: ${VERDICTS[r.verdict] || VERDICTS.unknown}. ${r.reason} `);
      if (r.source_url?.startsWith("https://")) tool.append(el("a", { href: r.source_url, target: "_blank", rel: "noreferrer", textContent: `Official source: ${new URL(r.source_url).hostname}` }));
      if (r.checked_at) tool.append(` Checked ${r.checked_at}.`);
    });
  }

  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    dialog, .toast { font: 16px/1.5 "Segoe UI", system-ui, sans-serif; color: #2b2926; background: #fff; border: 1px solid #e4e0d6; text-align: left; }
    dialog { width: min(560px, calc(100vw - 24px)); max-height: calc(100vh - 32px); overflow: auto; margin: auto; padding: 24px; border-radius: 20px; }
    dialog::backdrop { background: #1d1b18a6; }
    h2 { font-size: 23px; line-height: 1.25; font-weight: 600; margin: 12px 0 4px; } h3 { font-size: 16px; font-weight: 600; margin: 16px 0 6px; } p { margin: 6px 0; }
    pre { font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; padding: 12px 14px; max-height: 150px; overflow: auto; background: #faf8f3; border: 1px solid #e4e0d6; border-radius: 14px; }
    .level, .sim { display: inline-block; border: 1px solid; border-radius: 999px; padding: 1px 12px; font-weight: 600; } .sim { margin-right: 8px; }
    .high { color: #8f1d14; background: #fde8e6; } .medium, .sim { color: #6f4a00; background: #fdf0d5; } .low { color: #1f5a3a; background: #e4f2e9; }
    .tool { margin-top: 14px; } a, summary { color: #3d35b0; } summary { cursor: pointer; font-weight: 600; padding: 4px 0; } details { margin-top: 8px; }
    button { font: inherit; font-weight: 600; min-height: 42px; padding: 8px 18px; border-radius: 999px; border: 1px solid #8d887d; background: #fff; color: #2b2926; cursor: pointer; }
    button:hover { background: #ebe8e0; } button.main { background: #34312d; border-color: #34312d; color: #fff; } button.main:hover { background: #000; } button:disabled { opacity: .6; }
    .chips, .actions { display: flex; flex-wrap: wrap; gap: 8px; } .actions { margin: 20px 0 12px; } .chips button { font-weight: 400; min-height: 36px; padding: 4px 14px; }
    .chips button[aria-pressed=true] { background: #3d35b0; border-color: #3d35b0; color: #fff; }
    details pre { margin-bottom: 10px; }
    :focus-visible { outline: 3px solid #3d35b0; outline-offset: 2px; }
    .toast { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; max-width: min(420px, calc(100vw - 32px)); padding: 14px 18px; border-radius: 16px; box-shadow: 0 6px 24px #0003; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .toast.bad { background: #fdf0d5; color: #6f4a00; }`;
})();
