// Shared by every page. Values are always added as text, never as HTML.
const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in node && k !== "list" ? (node[k] = v) : node.setAttribute(k, v);
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const TYPES = { api_key: "API key", password: "Password", payment: "Card number", national_id: "Government ID", client: "Client name",
  project: "Project name", email: "Email address", phone: "Phone number", amount: "Money amount" };
const TOOLS = { "chatgpt.com": "ChatGPT", "claude.ai": "Claude", "gemini.google.com": "Gemini", "mail.google.com": "Gmail", localhost: "Practice page" };
const NEEDS = { writing: "Writing", coding: "Coding", translation: "Translation", analysis: "Analysis", other: "Something else", none: "Not given" };
const ACTIONS = { masked: "Used the safer version", cancelled: "Did not share it", original: "Shared the original" };
const LEVELS = { high: "▲ High", medium: "◆ Medium", low: "● Low" };
const level = (s) => el("span", { className: `pill ${s}` }, LEVELS[s]);
const simulated = () => el("span", { className: "pill medium" }, "Simulated");
const when = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

// First step when the original went in, then steps that stop it happening again.
const STEPS = {
  api_key: ["Cancel the key and create a new one.", "Check recent use of the old key.", "Keep keys in a secrets manager, not in text."],
  password: ["Change the password now.", "Turn on two-step sign-in.", "Share logins through a password manager."],
  payment: ["Tell the payments team, who may need to block the card.", "Check whether this must be reported.", "Use test card numbers in examples."],
  national_id: ["Tell the privacy or HR lead.", "Check whether the person must be told.", "Remove ID numbers before using AI tools."],
  client: ["Tell the client's account owner.", "Check the client contract for rules on AI tools.", "Use placeholders for client names."],
  project: ["Tell the project owner.", "Decide if the project name should change.", "Use placeholders for project names."],
  email: ["Ask the team to delete the chat if the tool allows it.", "Check whether customer data rules apply.", "Remind the team about contact details."],
  phone: ["Ask the team to delete the chat if the tool allows it.", "Check whether customer data rules apply.", "Remind the team about contact details."],
  amount: ["Ask the finance owner if the figure is confidential.", "Use rounded or made-up figures with AI tools."],
};
const urgent = (a) => a.status === "open" && (a.severity === "high" || a.action === "original");

// ---- Sidebar
const PAGES = [["/dashboard", "Overview", "M3 11 12 4l9 7v9h-6v-6H9v6H3z"], ["/alerts-page", "Alerts", "M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"],
  ["/documents-page", "Documents", "M6 3h9l4 4v14H6zM9 12h7M9 16h7"], ["/practice", "Practice", "M4 5h16v11H10l-5 4v-4H4z"],
  ["/settings", "Settings", "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4"]];
function icon(path) {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linejoin": "round", "stroke-linecap": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  p.setAttribute("d", path);
  svg.append(p);
  return svg;
}
$("side").append(el("div", { className: "brand" }, el("img", { src: "/static/icon.svg", alt: "" }), "Incognitiaa"),
  ...PAGES.map(([href, name, path]) => el("a", { href, ...(location.pathname === href && { ariaCurrent: "page" }) }, icon(path), name)));

// ---- Server calls
const DEMO_KEY = "demo-key"; // demo only: must match DEMO_KEY in backend/.env
const adminKey = () => sessionStorage.getItem("admin") || "";
class ApiError extends Error {}

async function api(path, { method = "GET", body, file, headers } = {}) {
  let reply;
  try {
    reply = await fetch(path, { method, headers: { "x-key": DEMO_KEY, ...(adminKey() && { "x-admin-key": adminKey() }), ...(body && { "content-type": "application/json" }), ...headers },
      body: file || (body && JSON.stringify(body)) });
  } catch {
    throw new ApiError("The server is not answering. Check that it is running.");
  }
  if (reply.ok) return reply.json();
  const detail = (await reply.json().catch(() => ({}))).detail;
  const error = new ApiError(typeof detail === "string" ? detail : "The server did not accept that. Check the form and try again.");
  error.status = reply.status;
  throw error;
}

const problem = (error) => el("p", { className: "error", role: "alert" }, error instanceof ApiError ? error.message : "Something went wrong on this page. Reload it.");

const openWindow = (id) => api(`/documents/${id}/window`, { method: "POST" }); // black in screenshots

// Runs a button's job once at a time and shows any failure next to it.
function onPress(button, output, job) {
  button.addEventListener("click", async () => {
    button.disabled = true;
    try { await job(); } catch (e) { output.replaceChildren(problem(e)); }
    button.disabled = false;
  });
}

// ---- Admin sign-in: shows [data-admin] parts once the key works
async function asAdmin(ready) {
  const parts = document.querySelectorAll("[data-admin]");
  const open = async () => { await api("/usage"); parts.forEach((p) => (p.hidden = false)); };
  if (adminKey()) {
    try { await open(); return ready(); } catch (e) { if (e.status !== 401) { document.querySelector(".content").prepend(problem(e)); return; } sessionStorage.removeItem("admin"); }
  }
  const said = el("p", { role: "alert" }), input = el("input", { id: "admin", type: "password", autocomplete: "off", required: true });
  const form = el("form", { className: "card" }, el("h2", {}, "Security lead sign-in"), el("p", { className: "muted" }, "Alerts and settings need the admin key from the README."),
    el("label", { htmlFor: "admin" }, "Admin key"), input, el("button", { className: "btn" }, "Sign in"), said);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    sessionStorage.setItem("admin", input.value);
    try { await open(); form.remove(); ready(); } catch (e) { sessionStorage.removeItem("admin"); said.textContent = e.status === 401 ? "That key did not work." : e.message; }
  });
  document.querySelector(".content").prepend(form);
}

// Asks again every 3 seconds and redraws only when something changed.
function keepFresh(load, draw) {
  let last = "";
  const tick = async () => {
    try {
      const data = await load(), now = JSON.stringify(data);
      if (now !== last) { last = now; draw(data); }
      $("live").textContent = "● Live, updates every 3 seconds";
    } catch (e) { $("live").textContent = `⚠ Not updating. ${e.message}`; }
    setTimeout(tick, document.hidden ? 15000 : 3000);
  };
  tick();
  return () => { last = ""; };
}

// ---- Charts: one colour, every bar labelled, readable as a table
function bars(target, counts, names) {
  const rows = Object.entries(counts), most = Math.max(...rows.map(([, n]) => n));
  if (!rows.length) return target.replaceChildren(el("p", { className: "muted" }, "Nothing to show yet."));
  target.replaceChildren(el("table", { className: "bars" }, rows.map(([key, n]) => {
    const bar = el("i");
    bar.style.width = `${(85 * n) / most}%`;
    return el("tr", { title: `${names[key] || key}: ${n}` }, el("th", { scope: "row" }, names[key] || key), el("td", {}, el("div", {}, bar, el("span", {}, String(n)))));
  })));
}

function alertCard(a, changed) {
  const said = el("div"), next = a.status === "open" ? "done" : "open";
  const button = el("button", { className: "btn light" }, next === "done" ? "Mark done" : "Reopen");
  onPress(button, said, async () => { await api(`/alerts/${a.id}`, { method: "PATCH", body: { status: next } }); changed(); });
  const steps = a.action === "original" || a.type === "api_key" || a.type === "password" ? STEPS[a.type] : STEPS[a.type].slice(-1);
  return el("article", { className: "alert" },
    el("div", { className: "row" }, el("div", { className: "row left" }, level(a.severity), el("h3", {}, TYPES[a.type]), a.sample ? el("span", { className: "pill" }, "Sample") : null), button),
    el("div", { className: "meta" }, el("span", {}, "Tool ", el("b", {}, TOOLS[a.domain])), el("span", {}, "Outcome ", el("b", {}, ACTIONS[a.action])),
      el("span", {}, "Need ", el("b", {}, NEEDS[a.reason_code])), el("span", {}, "Team ", el("b", {}, a.team)), el("time", { dateTime: a.created_at.replace(" ", "T") + "Z" }, when(a.created_at))),
    el("ol", {}, steps.map((s) => el("li", {}, s))), a.type === "api_key" ? keyHelp() : null, said);
}

function keyHelp() {
  const pick = el("select", { ariaLabel: "Who issued the key" }, [["openai", "OpenAI"], ["github", "GitHub"], ["aws", "AWS"], ["tavily", "Tavily"]].map(([v, n]) => el("option", { value: v }, n)));
  const out = el("div", { ariaLive: "polite" }), button = el("button", { className: "btn light" }, "Get steps");
  onPress(button, out, async () => {
    const r = await api(`/remediation?issuer=${pick.value}`);
    if (!r.available) return out.replaceChildren(el("p", {}, "Official steps are unavailable right now."));
    out.replaceChildren(found(r), r.simulated ? simulated() : "", el("ol", {}, r.steps.map((s) => el("li", {}, s))), sourceLink(r.source_url) || "");
  });
  return el("details", {}, el("summary", {}, "Find the official steps to cancel this key"), el("div", { className: "row left" }, pick, button), out);
}

// The sentence Tavily found, as written on the official page.
const found = (r) => (r.quote ? el("p", {}, el("span", { className: "pill good" }, "Live"), ` Found by Tavily: “${r.quote}”`) : "");
const sourceLink = (url) => (url && url.startsWith("https://") ? el("a", { href: url, target: "_blank", rel: "noreferrer" }, `Official source: ${new URL(url).hostname}`) : null);
