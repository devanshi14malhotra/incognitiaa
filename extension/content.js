// Holds a paste, drop or file that looks private and asks what to do. The original stays in
// this page's memory only, and is dropped when the dialog closes.
(() => {
  globalThis.incognitiaaStop?.(); // never run twice in one page
  const { scan, mainType, judge } = globalThis.incognitiaaDetector;
  const files = globalThis.incognitiaaFiles;
  const domain = location.hostname;
  const MAIL = domain === "mail.google.com"; // only attachments are checked there, never what you write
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
  const WHY = { ordinary_word: "It's an ordinary word or number", test_value: "It's a made-up or test value", public: "It's already public", other: "Something else" };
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
    if (!text && data?.files.length) return holdFiles(event, data.files);
    if (!text || MAIL) return;
    let result;
    try { result = scan(text, settings); } catch { result = null; }
    if (result && !result.severity) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const place = remember(event);
    warn({ result, put: (action) => insert(place, action === "masked" ? result.safe : text) });
  }

  // A file is held, read on this device, then handed over, swapped for a safe copy, or dropped.
  const GAP = "\n\uE001\n"; // keeps files apart, so one value gets one number across all of them
  function holdFiles(event, list) {
    const chosen = [...list], target = event.composedPath()[0];
    if (chosen.every(files.isMedia)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "input") return; // "change" follows and does the work
    const { type, clientX, clientY } = event;
    const give = (ready) => {
      const data = new DataTransfer(), how = { bubbles: true, cancelable: true, composed: true };
      ready.forEach((f) => data.items.add(f));
      if (type === "change") {
        target.files = data.files;
        for (const name of ["input", "change"]) target.dispatchEvent(new Event(name, how));
      } else {
        const place = target.isConnected ? target : document.body;
        place.dispatchEvent(type === "drop" ? new DragEvent("drop", { ...how, clientX, clientY, dataTransfer: data }) : new ClipboardEvent("paste", { ...how, clipboardData: data }));
      }
      return true;
    };
    const cancel = () => {
      if (type === "change") target.value = ""; // so the same file can be chosen again
      else if (type === "drop") target.dispatchEvent(new DragEvent("dragleave", { bubbles: true })); // clears "drop here" overlays
    };
    checkFiles(chosen, give, cancel);
  }

  async function checkFiles(chosen, give, cancel) {
    const read = await Promise.all(chosen.map((f) => (files.isMedia(f) ? undefined : files.read(f))));
    const words = read.filter((t) => typeof t === "string"), unread = chosen.filter((_f, i) => read[i] === null).map((f) => f.name);
    let result;
    try { result = scan(words.join(GAP), settings); } catch { result = null; }
    const found = result?.severity && (!MAIL || judge(result.findings)[0] === "high"); // email often holds names and phone numbers
    if (result && !found && !unread.length) return give(chosen);
    const put = (action) => {
      if (action !== "masked") return give(chosen);
      const parts = result.safe.split(GAP);
      return give(chosen.flatMap((f, i) => {
        if (read[i] === undefined) return [f];
        if (read[i] === null) return []; // left out, as the dialog says
        const safe = parts.shift();
        return safe === read[i] ? [f] : [new File([safe], `${scan(f.name.replace(/\.\w+$/, ""), settings).safe} (safe copy).txt`, { type: "text/plain" })];
      }));
    };
    warn({ result: found ? { ...result, safe: result.safe.replaceAll(GAP, "\n\n") } : null, put, cancel, names: chosen.map((f) => f.name), unread });
  }
  const onFile = (e) => {
    const input = e.composedPath()[0];
    if (!(input instanceof HTMLInputElement) || input.type !== "file" || !input.files.length) return;
    if (!chrome.runtime?.id) return globalThis.incognitiaaStop();
    if (settings.enabled && e.isTrusted) holdFiles(e, input.files);
  };
  const onPaste = (e) => intercept(e, e.clipboardData), onDrop = (e) => intercept(e, e.dataTransfer);
  addEventListener("paste", onPaste, true);
  addEventListener("drop", onDrop, true);
  addEventListener("input", onFile, true);
  addEventListener("change", onFile, true);
  globalThis.incognitiaaStop = () => { close?.(); removeEventListener("paste", onPaste, true); removeEventListener("drop", onDrop, true); removeEventListener("input", onFile, true); removeEventListener("change", onFile, true); };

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

  let lastToast;
  function toast(text, bad, extra) {
    lastToast?.remove();
    const { host, root } = mount();
    lastToast = host;
    root.append(el("div", { className: `toast ${bad ? "bad" : ""}`, role: "status" }, el("span", { textContent: text }), extra));
    setTimeout(() => host.remove(), extra ? 30000 : 6000);
    return host;
  }

  // `result` is null when the text or file could not be checked. `put` hands it to the page.
  function warn({ result, put, cancel, names, unread = [] }) {
    close?.();
    const { host, root } = mount();
    // Keep key presses and pastes in the dialog away from the page's own shortcuts.
    for (const type of ["keydown", "keyup", "keypress", "input"]) host.addEventListener(type, (e) => e.stopPropagation());

    let reason = "none", done = false;
    const dialog = el("dialog");
    dialog.setAttribute("aria-labelledby", "title");
    const button = (text, onclick, className = "") => el("button", { type: "button", textContent: text, onclick, className });

    close = () => { done = true; close = null; host.remove(); put = null; };
    dialog.addEventListener("cancel", (e) => { e.preventDefault(); finish("cancelled"); }); // Esc

    async function finish(action) {
      if (done) return;
      const hand = put;
      close();
      if (action === "cancelled") cancel?.();
      const pasted = action === "cancelled" || hand(action);
      if (!pasted) offerCopy(action);
      if (!result) return;
      const saved = await send({ kind: "alert", body: { type: mainType(result.findings), domain, severity: result.severity, action, reason_code: reason } });
      if (!pasted) return;
      const what = (names ? { masked: "Safe copy attached.", original: "Original attached.", cancelled: "Nothing was attached." }
        : { masked: "Safer version pasted.", original: "Original pasted.", cancelled: "Nothing was pasted." })[action];
      toast(`${what} ${saved ? `Security was told the type of risk, not the ${names ? "file" : "text"}.` : "The alert was not sent."}`, !saved);
    }

    function offerCopy(action) {
      if (action !== "masked") { toast("This page did not accept the text. Paste it again to retry.", true); return; }
      const copy = button("Copy safer version", async () => {
        try { await navigator.clipboard.writeText(result.safe); shown.remove(); toast("Copied. Paste it where you need it."); } catch { copy.textContent = "Copying was blocked"; }
      });
      const shown = toast("This page did not accept the text.", true, copy);
    }

    if (!result) {
      dialog.append(el("h2", { id: "title", textContent: `We could not check this ${names ? "file" : "text"}` }),
        el("p", { textContent: names ? `${unread.join(", ") || "This file"} has not been attached. Only Word (.docx) and plain text files up to 5 MB can be read, so look through it yourself first.` : "Look through it yourself before you share it. It has not been pasted." }),
        el("div", { className: "actions" }, button(names ? "Don't attach" : "Don't paste", () => finish("cancelled"), "main"), button(names ? "I checked it, attach" : "I checked it, paste", () => finish("original"))));
      root.append(dialog);
      return dialog.showModal();
    }

    // An email goes to a person you chose, so a client's own figures may be sent. Logins, cards and IDs may not.
    const isBlocked = () => result.severity === "high" && !(MAIL && !["api_key", "password", "payment", "national_id"].includes(mainType(result.findings)));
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

    // "This isn't a secret": says which rule was wrong and why, from fixed lists. The value stays hidden.
    let why = null, wrong = result.findings.length === 1 ? result.findings[0] : null;
    const choices = (list, pick) => {
      const box = el("div", { className: "chips" });
      for (const [value, label] of list) {
        const chip = button(label, () => {
          pick(value);
          for (const c of box.children) c.setAttribute("aria-pressed", String(c === chip));
          report.disabled = !wrong || !why;
        });
        chip.setAttribute("aria-pressed", String(value === wrong));
        box.append(chip);
      }
      return box;
    };
    const told = el("p");
    told.setAttribute("role", "status");
    const report = button("Report this mistake", async () => {
      report.disabled = true;
      told.textContent = "Sending…";
      const r = await send({ kind: "report", body: { rule: wrong.rule, why, domain } });
      told.textContent = r ? "Reported, thank you. Security will review it. It stays hidden for now, so use the safer version." : "The report was not sent. Try again.";
      if (!r) report.disabled = false;
      else mistake.querySelectorAll("button").forEach((b) => (b.disabled = true));
    });
    report.disabled = true;
    const mistake = el("details", {}, el("summary", { textContent: "This isn't a secret" }),
      el("p", { textContent: "Tell security this warning is wrong, so it can improve. They see the kind of warning and your reason, never the text." }),
      el("h3", { textContent: "Which one is wrong?" }), choices(result.findings.slice(0, 20).map((f) => [f, `${f.placeholder} ${NAMES[f.type]}`]), (f) => (wrong = f)),
      el("h3", { textContent: "Why?" }), choices(Object.entries(WHY), (w) => (why = w)), el("div", { className: "actions" }, report), told);

    const badge = el("span"), says = el("p"), original = button(names ? "Attach original" : "Paste original", () => finish("original"));
    const show = () => {
      badge.className = `level ${result.severity}`;
      badge.textContent = LEVELS[result.severity];
      says.textContent = `We found ${new Intl.ListFormat("en").format(found)}. ${result.reason}`;
      original.hidden = isBlocked();
    };
    show();

    dialog.append(...[
      badge,
      el("h2", { id: "title", textContent: names ? "This file has private information" : "This has private information" }),
      says,
      names && el("p", { textContent: `File: ${names.join(", ")}` }),
      unread.length > 0 && el("p", { textContent: `We could not read ${unread.join(", ")}, so the safe copy leaves it out.` }),
      el("h3", { textContent: names ? "Safe copy (text only)" : "Safer version" }), el("pre", { textContent: result.safe, tabIndex: 0 }), !MAIL && tool,
      !MAIL && el("h3", { textContent: "What did you need help with? (optional)" }), !MAIL && chips,
      el("div", { className: "actions" }, button(names ? "Attach a safe copy" : "Paste a safer version", () => finish("masked"), "main"),
        original, button(names ? "Don't attach" : "Don't paste", () => finish("cancelled"))),
      mistake, cloud,
      el("details", {}, el("summary", { textContent: "Why am I seeing this?" }),
        el("p", { textContent: `Incognitiaa checked this ${names ? "file" : "text"} on your device. The original is not stored or sent to us. Security sees only the type of risk, this tool, your team and what you chose. Rules can miss things, so read the safer version first.` }))].filter(Boolean));
    root.append(dialog);
    dialog.showModal();
    dialog.querySelector(".main").focus();
    dialog.scrollTop = 0;

    if (!MAIL) send({ kind: "risk", domain }).then((r) => {
      if (r?.relaxed) { // security may have reviewed this rule since the last warning
        [result.severity, result.reason] = judge(result.findings, r.relaxed);
        show();
      }
      if (!r) return (tool.textContent = "This tool: ? Unknown. The server could not be reached. Your text is still protected here.");
      // What Tavily really found comes first. Only the verdict on it may be a sample.
      const live = r.quote && el("p", { className: "tool" }, el("span", { className: "sim live", textContent: "Live" }), `Found by Tavily: “${r.quote}”`);
      if (live) tool.before(live);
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
    .high { color: #8f1d14; background: #fde8e6; } .medium, .sim { color: #6f4a00; background: #fdf0d5; } .low, .live { color: #1f5a3a; background: #e4f2e9; }
    .tool { margin-top: 14px; } a, summary { color: #3d35b0; } summary { cursor: pointer; font-weight: 600; padding: 4px 0; } details { margin-top: 8px; }
    button { font: inherit; font-weight: 600; min-height: 42px; padding: 8px 18px; border-radius: 999px; border: 1px solid #8d887d; background: #fff; color: #2b2926; cursor: pointer; }
    button:hover { background: #ebe8e0; } button.main { background: #34312d; border-color: #34312d; color: #fff; } button.main:hover { background: #000; } button:disabled { opacity: .6; }
    .chips, .actions { display: flex; flex-wrap: wrap; gap: 8px; } .actions { margin: 20px 0 12px; } .chips button { font-weight: 400; min-height: 36px; padding: 4px 14px; }
    .chips button[aria-pressed=true] { background: #3d35b0; border-color: #3d35b0; color: #fff; }
    details pre { margin-bottom: 10px; } [hidden] { display: none; }
    :focus-visible { outline: 3px solid #3d35b0; outline-offset: 2px; }
    .toast { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; max-width: min(420px, calc(100vw - 32px)); padding: 14px 18px; border-radius: 16px; box-shadow: 0 6px 24px #0003; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .toast.bad { background: #fdf0d5; color: #6f4a00; }`;
})();
