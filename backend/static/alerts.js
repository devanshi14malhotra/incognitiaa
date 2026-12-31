let all = [];
function draw() {
  const shown = all.filter((a) => (!$("f-status").value || a.status === $("f-status").value) && (!$("f-severity").value || a.severity === $("f-severity").value));
  $("count").textContent = `${shown.length} of ${all.length} alerts`;
  $("list").replaceChildren(...(shown.length ? shown.map((a) => alertCard(a, refresh)) : [el("p", { className: "muted" }, all.length ? "No alerts match these filters." : "No alerts yet. Try the practice page, or add sample alerts in Settings.")]));
}
const load = () => api("/alerts");
async function refresh() { all = await load(); draw(); }
$("f-status").onchange = $("f-severity").onchange = draw;
asAdmin(() => keepFresh(load, (list) => { all = list; draw(); }));
