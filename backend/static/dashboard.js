const DAY = (d) => new Date(d + "T12:00:00Z").toLocaleDateString([], { weekday: "short", timeZone: "UTC" });

function draw([info, usage, alerts, reports]) {
  $("need").textContent = info.needs_action;
  const waiting = reports.waiting.length;
  $("wrong").hidden = !waiting;
  $("wrong").firstElementChild.textContent = `${waiting} warning${waiting === 1 ? "" : "s"} reported as wrong`;
  $("samples").hidden = !info.samples;
  $("used").textContent = `${usage.used} of ${usage.cap}`;
  $("usebar").ariaValueMax = usage.cap;
  $("usebar").ariaValueNow = usage.used;
  $("usebar").firstElementChild.style.width = `${usage.cap ? Math.min(100, (100 * usage.used) / usage.cap) : 0}%`;
  $("modes").replaceChildren(...["tavily", "nebius"].map((s) => el("span", { className: `pill ${usage[s] === "live" ? "good" : "medium"}` }, `${s === "tavily" ? "Tavily" : "Nebius"}: ${usage[s] === "live" ? "live" : "Simulated"}`)));
  $("stats").replaceChildren(...[["Caught today", info.today], ["Caught in 7 days", info.total], ["Used the safer version", info.by_action.masked || 0]]
    .map(([name, n]) => el("section", { className: "card" }, el("div", { className: "muted" }, name), el("div", { className: "stat" }, String(n)))));
  const top = alerts.filter(urgent).sort((a, b) => (b.action === "original") - (a.action === "original")).slice(0, 3); // leaks first
  $("next").replaceChildren(...(top.length ? top.map((a) => alertCard(a, redraw)) : [el("p", { className: "muted" }, alerts.length ? "Nothing urgent. Well done." : "No alerts yet. Try the practice page, or add sample alerts in Settings.")]));
  const inOrder = Object.fromEntries(["high", "medium", "low"].filter((s) => info.by_severity[s]).map((s) => [s, info.by_severity[s]]));
  bars($("c-severity"), inOrder, LEVELS);
  bars($("c-type"), info.by_type, TYPES);
  bars($("c-needs"), info.unmet_needs, NEEDS);
  bars($("c-tool"), info.by_tool, TOOLS);
  bars($("c-team"), info.by_team, {});
  const most = Math.max(1, ...info.trend.map((d) => d.count));
  $("c-trend").replaceChildren(el("ol", { className: "days" }, info.trend.map((d) => {
    const bar = el("i");
    bar.style.height = `${(80 * d.count) / most}%`;
    return el("li", { title: `${d.day}: ${d.count}`, ariaLabel: `${d.day}: ${d.count}` }, d.count ? String(d.count) : "", bar);
  })), el("div", { className: "daynames muted", ariaHidden: "true" }, info.trend.map((d) => el("span", {}, DAY(d.day)))));
}

const load = () => Promise.all([api("/insights"), api("/usage"), api("/alerts"), api("/reports")]);
async function redraw() { draw(await load()); }

onPress($("getbrief"), $("brief"), async () => {
  $("brief").replaceChildren(el("p", {}, "Writing…"));
  const r = await api("/insights/brief", { method: "POST" });
  $("brief").replaceChildren(r.simulated ? simulated() : "", r.available ? el("ol", { className: "steps" }, r.actions.map((a) => el("li", {}, a))) : el("p", {}, "The brief is unavailable right now."));
});
asAdmin(() => keepFresh(load, draw));
