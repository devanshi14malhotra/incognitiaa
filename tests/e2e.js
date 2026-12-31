// Drives the real extension and pages in the installed Chrome. Run: node tests/e2e.js [screenshot folder]
// Uses a throwaway profile and database, mock modes, and stand-in pages for the AI sites.
const { spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), assert = require("node:assert");

const ROOT = path.join(__dirname, ".."), PORT = 8765, BASE = `http://localhost:${PORT}`, SHOTS = process.argv[2];
const CHROME = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find((p) => p && fs.existsSync(p));
const PYTHON = [path.join(ROOT, "backend/.venv/Scripts/python.exe"), path.join(ROOT, "backend/.venv/bin/python")].find(fs.existsSync) || "python";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "incognitiaa-e2e-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, ms = 6000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await sleep(60);
  }
}

let server, chrome, nextId = 1, buffer = "";
const waiting = new Map(), listeners = [], errors = [];
function startServer() {
  server = spawn(PYTHON, ["-m", "uvicorn", "main:app", "--port", String(PORT), "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, NEBIUS_MODE: "mock", TAVILY_MODE: "mock", TAVILY_API_KEY: "", NEBIUS_API_KEY: "", APPROVED_DOMAINS: "", TAVILY_MAX_CALLS: "20", DEMO_KEY: "demo-key", ADMIN_KEY: "admin-demo", REVEAL_KEY: "reveal-demo", INCOGNITIAA_DB: path.join(tmp, "e2e.db") } });
  return until("server start", async () => (await fetch(`${BASE}/health`)).ok, 25000);
}
const stop = (p) => new Promise((r) => { if (!p || p.exitCode !== null || p.signalCode) return r(); p.once("exit", r); p.kill(); });

function startChrome() {
  chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${path.join(tmp, "profile")}`, "--no-first-run", "--no-default-browser-check", "--disable-sync",
    "--disable-background-networking", "--disable-component-update", "--window-size=1280,900", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  chrome.stdio[4].on("data", (d) => {
    buffer += d;
    const parts = buffer.split("\0");
    buffer = parts.pop();
    for (const p of parts) {
      const m = JSON.parse(p), w = waiting.get(m.id);
      if (w) { waiting.delete(m.id); m.error ? w[1](new Error(`${w[2]}: ${m.error.message}`)) : w[0](m.result); } else listeners.forEach((l) => l(m));
    }
  });
}
function cdp(method, params = {}, sessionId) {
  const id = nextId++;
  return new Promise((ok, no) => { waiting.set(id, [ok, no, method]); chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0"); });
}

class Page {
  static async open(url, stand) {
    const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
    const p = new Page();
    p.target = targetId;
    p.s = (await cdp("Target.attachToTarget", { targetId, flatten: true })).sessionId;
    p.on = (m, a) => cdp(m, a, p.s);
    listeners.push((m) => {
      if (m.sessionId !== p.s) return;
      if (m.method === "Runtime.exceptionThrown") errors.push(`${url}: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
      if (m.method === "Log.entryAdded" && m.params.entry.level === "error" && !/favicon|401|409|ERR_CONNECTION/.test(m.params.entry.text)) errors.push(`${url}: ${m.params.entry.text}`);
      if (m.method === "Fetch.requestPaused") p.on("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "text/html" }, { name: "content-security-policy", value: "default-src 'none'; require-trusted-types-for 'script'" }], body: Buffer.from(stand).toString("base64") }).catch(() => {});
    });
    for (const d of ["Page", "Runtime", "Log", "DOM"]) await p.on(`${d}.enable`);
    if (stand) await p.on("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await p.on("Page.navigate", { url });
    await until(`load ${url}`, () => p.js("document.readyState === 'complete' && location.href !== 'about:blank'"));
    return p;
  }
  async js(expression) {
    const r = await this.on("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  // Runs code inside the extension's closed shadow root, which page scripts cannot reach.
  async inDialog(body, selector = "DIALOG") {
    const { root } = await this.on("DOM.getDocument", { depth: -1, pierce: true });
    let hit = null;
    (function walk(n) { if (selector === "DIALOG" ? n.nodeName === "DIALOG" : n.attributes?.[1]?.startsWith("toast")) hit = n; [...(n.children || []), ...(n.shadowRoots || [])].forEach(walk); })(root);
    if (!hit) return null;
    const { object } = await this.on("DOM.resolveNode", { backendNodeId: hit.backendNodeId });
    const r = await this.on("Runtime.callFunctionOn", { objectId: object.objectId, functionDeclaration: `function(){${body}}`, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  }
  dialog() { return until("dialog", () => this.inDialog("return this.innerText")); }
  press(text) { return this.inDialog(`const b=[...this.querySelectorAll("button,summary")].find(b=>b.textContent.startsWith(${JSON.stringify(text)})); if(!b) return false; b.click(); return true`).then((r) => assert.ok(r, `button ${text}`)); }
  toast() { return until("toast", () => this.inDialog("return this.innerText", "TOAST")); }
  async key(key, code, keyCode, extra = {}) { for (const type of ["rawKeyDown", "keyUp"]) await this.on("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: keyCode, ...(type === "rawKeyDown" && extra) }); }
  paste() { return this.key("v", "KeyV", 86, { modifiers: 2, commands: ["paste"] }); }
  async copyThenPaste(name) {
    await this.js(`(async()=>{box.value=""; [...document.querySelectorAll("#fakes button")].find(b=>b.ariaLabel==="Copy: ${name}").click()})()`);
    await until("copied", () => this.js(`copied.textContent.includes(${JSON.stringify(name)}) && document.activeElement===box`));
    await this.paste();
  }
  async shot(name, width = 1280, height = 900, full = true) {
    if (!SHOTS) return;
    await this.on("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(120);
    const { data } = await this.on("Page.captureScreenshot", { captureBeyondViewport: full });
    fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
    await this.on("Emulation.clearDeviceMetricsOverride");
  }
}

const admin = async (p) => (await fetch(BASE + p, { headers: { "x-admin-key": "admin-demo" } })).json();
let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message.split("\n").slice(0, 6).join("\n     ")}`); }
}

async function main() {
  assert.ok(CHROME, "Chrome not found: set CHROME_PATH");
  startChrome();
  const [{ id }] = await Promise.all([cdp("Extensions.loadUnpacked", { path: path.join(ROOT, "extension") }), startServer()]);
  const options = await Page.open(`chrome-extension://${id}/options.html`);
  const sent = () => options.js("chrome.storage.session.get('sent').then(r=>r.sent||[])");
  await cdp("Browser.grantPermissions", { origin: BASE, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });

  await check("options save and connect", async () => {
    await options.js(`backend.value="https://evil.example"; form.requestSubmit()`);
    assert.match(await options.js("said.textContent"), /must start with/);
    await options.js(`backend.value="${BASE}"; test.click()`);
    await until("connected", () => options.js("said.textContent.startsWith('Connected')"));
    await options.js(`team.value="Finance"; form.requestSubmit()`);
    await until("saved", () => options.js("said.textContent==='Saved.'"));
    await options.shot("options");
  });

  const page = await Page.open(`${BASE}/practice`);
  await check("practice page sees the extension", () => until("on", () => page.js("ext.textContent.includes('Extension is on')")));

  await check("harmless text goes straight in and nothing is sent", async () => {
    await page.copyThenPaste("Harmless text");
    await until("pasted", () => page.js("box.value.startsWith('Write a Python')"));
    assert.deepStrictEqual(await sent(), []);
  });

  await check("secret is held, masked, inserted and reported within 5 s", async () => {
    await page.copyThenPaste("Client budget");
    const text = await page.dialog();
    assert.match(text, /High risk/);
    assert.match(text, /\[CLIENT_1\]'s budget is \[AMOUNT_1\] for \[PROJECT_1\]/);
    assert.ok(!/Paste original/.test(text) && !/Acme|50 lakh|Falcon/.test(text));
    assert.strictEqual(await page.js("box.value"), "");
    await page.shot("dialog", 1280, 860, false);
    await page.press("Writing");
    const start = Date.now();
    await page.press("Paste a safer version");
    await until("inserted", () => page.js("box.value.startsWith('[CLIENT_1]')"));
    const [alert] = await until("alert", async () => { const a = await admin("/alerts"); return a.length && a; }, 5000);
    assert.ok(Date.now() - start < 5000);
    assert.deepStrictEqual([alert.type, alert.domain, alert.severity, alert.action, alert.reason_code, alert.team], ["client", "localhost", "high", "masked", "writing", "Finance"]);
    assert.match(await page.toast(), /Safer version pasted/);
  });

  await check("second check needs consent and sends only masked text", async () => {
    await page.copyThenPaste("Contact details");
    await page.dialog();
    await page.press("Get a second check");
    assert.ok(!(await sent()).some((e) => e.url.endsWith("/check-masked")));
    await page.press("I agree");
    await until("answer", () => page.inDialog("return this.innerText.includes('Simulated: no real check')"));
    const [entry] = (await sent()).filter((e) => e.url.endsWith("/check-masked"));
    assert.deepStrictEqual(JSON.parse(entry.body), { masked_text: "Reply to [EMAIL_1] or call [PHONE_1]" });
    await page.press("Paste original"); // allowed: medium risk
    await until("original", () => page.js("box.value.includes('priya@acme.example')"));
  });

  await check("Esc cancels", async () => {
    await page.copyThenPaste("API key");
    await page.dialog();
    await page.key("Escape", "Escape", 27);
    await until("closed", async () => !(await page.inDialog("return true")));
    assert.strictEqual(await page.js("box.value"), "");
  });

  await check("dropped text is held too", async () => {
    const { x, y } = await page.js("(()=>{const r=box.getBoundingClientRect();return {x:r.x+30,y:r.y+20}})()");
    const data = { items: [{ mimeType: "text/plain", data: "card 4111 1111 1111 1111" }], dragOperationsMask: 1 };
    for (const type of ["dragEnter", "dragOver", "drop"]) await page.on("Input.dispatchDragEvent", { type, x, y, data });
    assert.match(await page.dialog(), /a card number/);
    await page.press("Paste a safer version");
    await until("inserted", () => page.js("box.value.includes('card [CARD_1]')"));
  });

  await check("privacy: no request ever held an original value", async () => {
    const all = JSON.stringify(await sent());
    await until("9 requests", async () => (await sent()).filter((e) => e.result === "Delivered").length === 9); // 4 tool checks, 4 alerts, 1 second check
    for (const secret of ["Acme", "50 lakh", "Falcon", "priya", "98765", "4111", "sk-test"]) assert.ok(!all.includes(secret), secret);
    assert.deepStrictEqual(Object.keys(await options.js("chrome.storage.local.get()")).sort(), ["backend", "clients", "demoKey", "projects", "team"]);
  });

  for (const site of ["chatgpt.com", "claude.ai", "gemini.google.com"]) {
    await check(`${site} stand-in with a rich text box and strict page policy`, async () => {
      const p = await Page.open(`https://${site}/`, "<!doctype html><title>Stand-in</title><div id=box contenteditable=true><p><br></p></div>");
      await page.js("navigator.clipboard.writeText('Hello Globex, the fee is $90,000')").catch(async () => { await cdp("Target.activateTarget", { targetId: page.target }); await page.js("navigator.clipboard.writeText('Hello Globex, the fee is $90,000')"); });
      await cdp("Target.activateTarget", { targetId: p.target });
      await p.js("box.focus()");
      await p.paste();
      await p.dialog();
      const text = await until("source", () => p.inDialog("return this.innerText.includes('Official source') && this.innerText"));
      assert.match(text, /Simulated.*Use with caution/s);
      await p.press("Paste a safer version");
      await until("inserted", () => p.js("box.innerText.includes('Hello [CLIENT_1], the fee is [AMOUNT_1]')"));
      await until("alert", async () => (await admin("/alerts"))[0].domain === site);
      await cdp("Target.closeTarget", { targetId: p.target });
    });
  }

  await check("a key inside a long prompt is caught every time", async () => {
    const p = await Page.open("https://chatgpt.com/", "<!doctype html><title>Stand-in</title><div id=box contenteditable=true><p><br></p></div>");
    const prompt = "Build a web app with React and FastAPI. Here's my API key gh_aaaaaaaa. Include a /api/recommend endpoint and a dark-mode UI.";
    await cdp("Target.activateTarget", { targetId: page.target });
    await page.js(`navigator.clipboard.writeText(${JSON.stringify(prompt)})`);
    await cdp("Target.activateTarget", { targetId: p.target });
    await p.js("box.focus()");
    for (const n of [1, 2, 3]) {
      await p.paste();
      await p.dialog();
      await p.press("Paste a safer version");
      await until(`round ${n}`, () => p.js(`box.innerText.split("Here's my API key [API_KEY_1]. Include").length === ${n + 1} && !box.innerText.includes("gh_")`));
    }
    await cdp("Target.closeTarget", { targetId: p.target });
  });

  await check("popup lists payloads and can switch checking off", async () => {
    const p = await Page.open(`chrome-extension://${id}/popup.html`);
    await until("list", () => p.js("list.innerText.includes('/check-masked') && list.innerText.includes('[EMAIL_1]')"));
    await p.shot("popup", 400, 700, false);
    await p.js("on.click()");
    await cdp("Target.activateTarget", { targetId: page.target });
    await until("off", () => page.js("ext.textContent.includes('switched off')"));
    await page.copyThenPaste("API key");
    await until("passes", () => page.js("box.value.includes('sk-test')"));
    await p.js("on.click()");
    await until("on again", () => page.js("ext.textContent.includes('is on')"));
  });

  await check("dashboard, alerts, settings and documents work", async () => {
    const p = await Page.open(`${BASE}/settings`);
    await until("sign in", () => p.js("!!document.getElementById('admin')"));
    await p.js("admin.value='wrong'; admin.form.requestSubmit()");
    await until("refused", () => p.js("document.body.innerText.includes('That key did not work')"));
    await p.js("admin.value='admin-demo'; admin.form.requestSubmit()");
    await until("tools", () => p.js("document.querySelectorAll('#tools button').length===3 && accuracy.innerText.includes('Precision')"));
    await p.js("add.click()");
    await until("samples", () => p.js("sampled.textContent.includes('Added 12')"));
    await p.js("document.querySelector('#tools button').click()");
    await until("tool", () => p.js("tools.innerText.includes('Simulated')"));
    const go = async (where, ready) => { await p.on("Page.navigate", { url: BASE + where }); await until(where, () => p.js(ready)); await sleep(100); };
    const narrow = async (name) => {
      await p.shot(name, 1280, 1400);
      await p.on("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: false });
      await sleep(100);
      const wide = await p.js("document.documentElement.scrollWidth");
      await p.shot(`${name}-narrow`, 360, 1200);
      await p.on("Emulation.clearDeviceMetricsOverride");
      assert.ok(wide <= 360, `${name} scrolls sideways at 360 px (${wide})`);
    };
    await narrow("settings");
    await go("/dashboard", "document.querySelectorAll('#next article').length===3 && document.querySelectorAll('.days li').length===7");
    await p.js("getbrief.click()");
    await until("brief", () => p.js("document.querySelectorAll('#brief li').length===3 && brief.innerText.includes('Simulated')"));
    await p.shot("overview-top", 1280, 1000, false);
    await narrow("overview");
    await go("/alerts-page", "document.querySelectorAll('#list article').length>10");
    const open = await p.js("document.querySelectorAll('#list article').length");
    await p.js("document.querySelector('#list article button').click()");
    await until("done", () => p.js(`document.querySelectorAll('#list article').length===${open - 1}`));
    await p.js("(()=>{const d=document.querySelector('#list details'); d.open=true; d.querySelector('button').click()})()");
    await until("key steps", () => p.js("document.querySelector('#list details').innerText.includes('Official source')"));
    await narrow("alerts");
    await go("/documents-page", "docs.innerText.includes('Sample budget')");
    await p.js("example.click(); draft.requestSubmit()");
    await until("suggested", () => p.js("document.querySelectorAll('.tagrow').length===5 && save.disabled"));
    await p.js("[...document.querySelectorAll('#tags button')][0].click()");
    assert.ok(!/Globex|20 lakh/.test(await p.js("preview.textContent")));
    await narrow("documents");
    await p.js("save.click()");
    await until("saved", () => p.js("docs.innerText.includes('Teal pilot')"));
    await go("/practice", "!!document.querySelector('#fakes button')");
    await narrow("practice");
  });

  await check("viewer hides values, reveals while held for 5 s, logs and watermarks", async () => {
    const p = await Page.open(`${BASE}/viewer?id=1`);
    await until("docs", () => p.js("which.options.length>=1"));
    await p.js("who.value='Test Viewer'; rkey.value='reveal-demo'; enter.requestSubmit()");
    await until("open", () => p.js("!paper.hidden && document.querySelectorAll('.secret').length===3"));
    assert.ok(!/Acme|50 lakh/.test(await p.js("document.documentElement.outerHTML")));
    assert.ok(await p.js("watermark.textContent.includes('Test Viewer')"));
    await p.shot("viewer", 1280, 640, false);
    const at = await p.js("(()=>{const r=document.querySelectorAll('.secret')[1].getBoundingClientRect();return {x:r.x+10,y:r.y+8}})()");
    const mouse = (type) => p.on("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
    await cdp("Target.activateTarget", { targetId: p.target });
    await mouse("mousePressed");
    await until("shown", () => p.js("doc.innerText.includes('₹50 lakh')"));
    await mouse("mouseReleased");
    assert.ok(!(await p.js("doc.innerText.includes('₹50 lakh')")));
    await mouse("mousePressed");
    await until("shown again", () => p.js("doc.innerText.includes('₹50 lakh')"));
    const start = Date.now();
    await until("hidden after 5 s", () => p.js("!doc.innerText.includes('₹50 lakh')"), 7000);
    assert.ok(Date.now() - start > 4000);
    await mouse("mouseReleased");
    const log = await admin("/reveals");
    assert.deepStrictEqual([log.length, log[0].viewer_name, log[0].field], [2, "Test Viewer", 2]);
  });

  await check("an open tab stays protected after the extension is reloaded", async () => {
    await cdp("Extensions.loadUnpacked", { path: path.join(ROOT, "extension") }); // replaces the running copy
    const again = await Page.open(`chrome-extension://${id}/options.html`);
    assert.strictEqual(await again.js("chrome.storage.local.get('backend').then((r) => r.backend)"), BASE); // settings survive
    await sleep(500);
    await cdp("Target.activateTarget", { targetId: page.target });
    const before = (await admin("/alerts")).length;
    for (const n of [1, 2]) { // twice, without refreshing the page
      await page.copyThenPaste("Password");
      await page.dialog();
      await page.press("Paste a safer version");
      await until("masked", () => page.js("box.value==='The staging password is [PASSWORD_1]'"));
      await until("alert", async () => (await admin("/alerts")).length === before + n).catch(async (e) => { throw new Error(`${e.message}, round ${n}, toast: ${await page.toast()}`); });
    }
  });

  await check("server down: still masks, says unknown and alert not sent", async () => {
    await stop(server);
    await cdp("Target.activateTarget", { targetId: page.target });
    await page.copyThenPaste("Password");
    await until("unknown", () => page.inDialog("return this.innerText.includes('Unknown. The server could not be reached')"));
    await page.press("Paste a safer version");
    await until("masked", () => page.js("box.value==='The staging password is [PASSWORD_1]'"));
    assert.match(await until("toast", async () => { const t = await page.toast(); return t.includes("not sent") && t; }), /not sent/);
  });

  await check("no script or policy errors on any page", async () => assert.deepStrictEqual(errors, []));
}

const guard = setTimeout(() => { console.log("FAIL took too long"); failed++; finish(); }, 100000);
async function finish() {
  clearTimeout(guard);
  await cdp("Browser.close").catch(() => {});
  await Promise.all([stop(server), stop(chrome)]);
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows may still hold a file */ }
  console.log(failed ? `${failed} failed` : "All end-to-end checks passed");
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { failed++; console.log("FAIL setup:", e.message); }).then(finish);
