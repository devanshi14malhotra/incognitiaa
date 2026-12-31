const $ = (id) => document.getElementById(id);
const el = (tag, textContent, className = "") => Object.assign(document.createElement(tag), { textContent, className });

incognitiaaSettings.load().then((s) => ($("on").checked = s.enabled));
$("on").onchange = () => chrome.storage.local.set({ enabled: $("on").checked });
$("options").onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };
$("clear").onclick = () => chrome.storage.session.set({ sent: [] });

async function draw() {
  const { sent = [] } = await chrome.storage.session.get("sent");
  $("list").replaceChildren(...(sent.length ? sent.map((e) => {
    const item = el("div", "", "item");
    item.append(el("div", `${new Date(e.at).toLocaleTimeString()} · ${e.result}`, "muted"), el("pre", `${e.method} ${e.url}`));
    if (e.body) item.append(el("pre", e.body));
    return item;
  }) : [el("p", "Nothing has been sent.")]));
}
chrome.storage.session.onChanged.addListener(draw);
draw();
