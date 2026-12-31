const percent = (n) => (n === null ? "–" : `${Math.round(n * 100)}%`);
async function services() {
  const u = await api("/usage");
  $("services").replaceChildren(el("table", { className: "data" }, [["Tavily search", u.tavily], ["Nebius model", u.nebius]].map(([name, mode]) =>
    el("tr", {}, el("th", { scope: "row" }, name), el("td", {}, mode === "live" ? el("span", { className: "pill good" }, "Live") : simulated()))),
    el("tr", {}, el("th", { scope: "row" }, "Tavily searches"), el("td", {}, `${u.used} of ${u.cap} used`))), el("p", { className: "muted" }, "Change modes in backend/.env, then restart the server."));
  return u;
}
async function start() {
  const u = await services();
  $("tools").replaceChildren(...Object.entries(TOOLS).filter(([d]) => d !== "localhost" && d !== "mail.google.com").map(([domain, name]) => {
    const out = el("div", { ariaLive: "polite" }), button = el("button", { className: "btn light", ariaLabel: `Check ${name}` }, "Check again");
    onPress(button, out, async () => {
      if (u.tavily === "live" && !confirm(`Use one Tavily search to check ${name}?`)) return;
      const r = await api("/tool-risk/refresh", { method: "POST", body: { domain } });
      out.replaceChildren(found(r), el("p", {}, r.simulated ? simulated() : "", ` ${r.verdict[0].toUpperCase() + r.verdict.slice(1)}. ${r.reason} `, r.checked_at ? `Checked ${r.checked_at}. ` : "", sourceLink(r.source_url) || ""));
      services();
    });
    return el("div", { className: "fake" }, el("div", { className: "row" }, el("strong", {}, name), button), out);
  }));
}
onPress($("add"), $("sampled"), async () => { const r = await api("/samples", { method: "POST" }); $("sampled").textContent = r.added ? `Added ${r.added} sample alerts.` : "The sample alerts are already there."; });
onPress($("remove"), $("sampled"), async () => { const r = await api("/samples", { method: "DELETE" }); $("sampled").textContent = `Removed ${r.removed} sample alerts. Real alerts were kept.`; });
$("out").onclick = () => { sessionStorage.removeItem("admin"); location.reload(); };

api("/static/accuracy.json").then((r) => {
  $("accuracy").replaceChildren(el("p", {}, `Tested on ${r.samples} made-up texts, ${r.harmless} of them harmless. We wrote the texts ourselves and fixed some rules after the first run, so expect lower numbers on real text.`),
    el("div", { className: "grid three" }, [["Warnings that were right", percent(r.precision)], ["Private texts caught", percent(r.recall)], ["Private values missed", String(r.misses.length)]].map(([n, v]) => el("div", { className: "card" }, el("div", { className: "muted" }, n), el("div", { className: "stat" }, v)))),
    el("div", { className: "scroll" }, el("table", { className: "data" }, el("tr", {}, ["Type", "Right", "Wrong", "Missed", "Precision", "Recall"].map((h) => el("th", { scope: "col" }, h))),
      Object.entries(r.byType).map(([t, k]) => el("tr", {}, el("th", { scope: "row" }, TYPES[t] || "Vague secrets, no rule"), [k.right, k.wrong, k.missed, percent(k.precision), percent(k.recall)].map((c) => el("td", {}, String(c))))))),
    el("details", {}, el("summary", {}, "See what it got wrong"), el("h3", {}, "Missed"), el("ul", {}, r.misses.map((m) => el("li", {}, m.text))), el("h3", {}, "False alarms"), el("ul", {}, r.falseAlarms.map((t) => el("li", {}, t)))));
}).catch((e) => $("accuracy").replaceChildren(problem(e)));
asAdmin(() => start().catch((e) => $("services").replaceChildren(problem(e))));
