const desktop = navigator.userAgent.includes("Electron");
document.body.classList.toggle("desktop", desktop);
$("warn").hidden = desktop;
let viewer = "", key = "", hide = () => {};

for (const type of ["copy", "cut", "contextmenu", "dragstart", "selectstart"]) $("paper").addEventListener(type, (e) => e.preventDefault());
document.addEventListener("copy", (e) => { if (!$("paper").hidden) e.preventDefault(); });
addEventListener("blur", () => hide());
addEventListener("pagehide", () => hide());
document.addEventListener("visibilitychange", () => hide());

api("/documents").then((docs) => {
  $("which").append(...docs.map((d) => el("option", { value: d.id }, d.name)));
  const wanted = new URLSearchParams(location.search).get("id");
  if (docs.some((d) => String(d.id) === wanted)) $("which").value = wanted;
}).catch((e) => ($("problem").textContent = e.message));

$("enter").onsubmit = async (event) => {
  event.preventDefault();
  $("problem").textContent = "";
  try {
    const doc = await api(`/documents/${$("which").value}`);
    viewer = $("who").value.trim();
    key = $("rkey").value;
    $("rkey").value = "";
    $("title").textContent = doc.name;
    $("hint").textContent = key ? "Hold a hidden value to read it for up to 5 seconds. Each reveal is recorded with your name." : "Values shown as ***** are hidden. You need a reveal key to read them.";
    $("doc").replaceChildren(...doc.parts.map((p) => (p.text !== undefined ? p.text : field(doc.id, p))));
    $("watermark").replaceChildren(...Array.from({ length: 60 }, () => el("span", {}, `${viewer} · ${new Date().toLocaleString()}`)));
    $("ask").hidden = true;
    $("paper").hidden = false;
    $("close").focus();
  } catch (e) { $("problem").textContent = e.message; }
};
$("close").onclick = () => { hide(); key = ""; $("doc").replaceChildren(); $("paper").hidden = true; $("ask").hidden = false; $("who").focus(); };

function field(id, { field: n, type }) {
  const name = `Hidden ${TYPES[type].toLowerCase()}`;
  if (!key) return el("span", { className: "secret", title: name }, "*****");
  const node = el("button", { type: "button", className: "secret", ariaLabel: `${name}. Hold to reveal.` }, "*****");
  const show = async () => {
    hide();
    let held = true, timer;
    hide = () => { held = false; clearTimeout(timer); node.textContent = "*****"; node.classList.remove("shown"); node.ariaLabel = `${name}. Hold to reveal.`; };
    const mine = hide;
    try {
      const r = await api(`/documents/${id}/reveal/${n}`, { method: "POST", body: { viewer_name: viewer }, headers: { "x-reveal-key": key } });
      if (!held) return; // let go before the answer came
      node.textContent = r.value;
      node.ariaLabel = r.value;
      node.classList.add("shown");
      timer = setTimeout(mine, r.seconds * 1000);
    } catch (e) { $("hint").textContent = e.status === 401 ? "That reveal key did not work." : e.message; }
  };
  node.onpointerdown = (e) => { if (e.button === 0) show(); };
  node.onpointerup = node.onpointerleave = node.onpointercancel = node.onblur = () => hide();
  node.onkeydown = (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); show(); } };
  node.onkeyup = () => hide();
  return node;
}
