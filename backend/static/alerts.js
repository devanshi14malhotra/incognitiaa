let all = [];
function draw() {
  const shown = all.filter((a) => (!$("f-status").value || a.status === $("f-status").value) && (!$("f-severity").value || a.severity === $("f-severity").value));
  $("count").textContent = `${shown.length} of ${all.length} alerts`;
  $("list").replaceChildren(...(shown.length ? shown.map((a) => alertCard(a, refresh)) : [el("p", { className: "muted" }, all.length ? "No alerts match these filters." : "No alerts yet. Try the practice page, or add sample alerts in Settings.")]));
}
const load = () => api("/alerts");
async function refresh() { all = await load(); draw(); }
$("f-status").onchange = $("f-severity").onchange = draw;

// ---- Warnings reported as wrong
const RULES = { key_format: "Key in a known format, like sk-…", key_named: "Words like “api key = …”", key_spoken: "Words like “my api key is …”", password_named: "Words like “password: …”",
  password_spoken: "Words like “my password is …”", login_link: "Login inside a web address", card: "Card number", national_id: "Government ID", email: "Email address",
  project: "Project name", client: "Client name", phone: "Phone number", amount: "Money amount" };
const WHY = { ordinary_word: "An ordinary word or number", test_value: "A made-up or test value", public: "Already public", other: "Something else" };
function drawReports({ waiting, rules, needed }) {
  const act = (name, path, method, body, style = "btn light") => {
    const button = el("button", { className: style }, name);
    onPress(button, $("reportsaid"), async () => { drawReports(await api(path, { method, body })); $("reportsaid").replaceChildren(); });
    return button;
  };
  $("waiting").replaceChildren(...(waiting.length ? waiting.map((r) => el("article", { className: "alert" },
    el("div", { className: "row" }, el("h3", {}, RULES[r.rule]), el("div", { className: "row" },
      act("Yes, it was wrong", `/reports/${r.id}`, "PATCH", { verdict: "mistake" }, "btn"), act("No, it was a secret", `/reports/${r.id}`, "PATCH", { verdict: "secret" }))),
    el("div", { className: "meta" }, el("span", {}, "Reason ", el("b", {}, WHY[r.why])), el("span", {}, "Tool ", el("b", {}, TOOLS[r.domain])), el("span", {}, "Team ", el("b", {}, r.team)),
      el("time", { dateTime: r.created_at.replace(" ", "T") + "Z" }, when(r.created_at))))) : [el("p", { className: "muted" }, "Nothing to review.")]));
  const reviewed = rules.filter((r) => r.mistakes + r.secrets);
  const state = (r) => (r.relaxed ? el("span", { className: "pill good" }, "Learned: warns, no longer blocks") : r.strict ? "Exact format, so it always blocks" : `Changes after ${needed} confirmed mistakes`);
  $("learned").replaceChildren(reviewed.length ? el("table", { className: "data" }, el("tr", {}, ["Rule", "Wrong", "Right", "Now", ""].map((h) => el("th", { scope: "col" }, h))),
    reviewed.map((r) => el("tr", {}, el("th", { scope: "row" }, RULES[r.rule]), el("td", {}, String(r.mistakes)), el("td", {}, String(r.secrets)), el("td", {}, state(r)),
      el("td", {}, r.relaxed ? act("Undo", "/reports/reset", "POST", { rule: r.rule }) : ""))))
    : el("p", { className: "muted" }, `Nothing yet. After ${needed} confirmed mistakes, a rule still warns but no longer blocks.`));
}
asAdmin(() => keepFresh(() => Promise.all([load(), api("/reports")]), ([list, reports]) => { all = list; draw(); drawReports(reports); }));
