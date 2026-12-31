// Positions are counted in characters (Array.from), matching the server, so emoji stay in one piece.
let tags = [];
const EXAMPLE = "Project Teal (made-up data)\n\nClient: Globex\nFee: ₹20 lakh\nContact: sam@globex.example, 98765 43210\nThe pilot starts in March.";
$("kind").append(...Object.entries(TYPES).map(([value, name]) => el("option", { value }, name)));
const say = (text) => $("said").replaceChildren(text);

function review() {
  const chars = Array.from($("text").value);
  $("review").hidden = !tags.length;
  $("tags").replaceChildren(el("button", { type: "button", className: "btn light", onclick: () => { tags.forEach((t) => (t.ok = true)); review(); } }, "Approve all"),
    ...tags.map((t) => el("label", { className: "tagrow" }, el("input", { type: "checkbox", checked: t.ok, onchange: (e) => { t.ok = e.target.checked; preview(); } }),
      el("span", {}, chars.slice(t.start, t.end).join("")), el("span", { className: "pill" }, TYPES[t.type]))));
  preview();
}
function build(hide) {
  const chars = Array.from($("text").value);
  let out = "", at = 0;
  for (const t of tags.filter((x) => x.ok)) { out += chars.slice(at, t.start).join("") + hide(chars.slice(t.start, t.end).join(""), t.type); at = t.end; }
  return out + chars.slice(at).join("");
}
function preview() {
  const n = tags.filter((t) => t.ok).length;
  $("preview").textContent = build(() => "*****");
  $("save").disabled = !n;
  $("save").textContent = n ? `Save with ${n} hidden value${n > 1 ? "s" : ""}` : "Approve at least one value to save";
}
$("text").oninput = () => { if (tags.length) { tags = []; review(); say("The text changed, so the marks were cleared."); } };
$("example").onclick = () => { $("name").value = "Teal pilot (made up)"; $("text").value = EXAMPLE; tags = []; review(); };
$("draft").onsubmit = async (e) => {
  e.preventDefault();
  say("Looking for secrets…");
  try {
    const sent = $("text").value, r = await api("/documents/suggest-tags", { method: "POST", body: { text: sent } });
    if (sent !== $("text").value) return say("The text changed. Ask for suggestions again.");
    if (!r.available) return say("Suggestions are unavailable. You can still mark words yourself.");
    tags = r.spans.map((s) => ({ ...s, ok: false }));
    $("said").replaceChildren(...(r.simulated ? [simulated(), " Simple rules stood in for the AI model. "] : []), tags.length ? `Found ${tags.length}. Approve the ones to hide.` : "Nothing found. You can mark words yourself.");
    review();
  } catch (error) { $("said").replaceChildren(problem(error)); }
};
$("mark").onclick = () => {
  const box = $("text"), text = box.value, picked = text.slice(box.selectionStart, box.selectionEnd);
  if (!picked.trim()) return say("Select some words in the document text first.");
  const start = Array.from(text.slice(0, box.selectionStart)).length, end = start + Array.from(picked).length;
  if (tags.some((t) => start < t.end && end > t.start)) return say("That overlaps something already marked.");
  tags = [...tags, { start, end, type: $("kind").value, ok: true }].sort((a, b) => a.start - b.start);
  review();
  say("Marked.");
};
onPress($("save"), $("said"), async () => {
  if (!$("draft").reportValidity()) return;
  await api("/documents", { method: "POST", body: { name: $("name").value, tagged_text: build((v, type) => `<secret type="${type}">${v}</secret>`) } });
  $("draft").reset();
  tags = [];
  review();
  say("Saved. Open it in the viewer.");
  list();
});

async function list() {
  try {
    const docs = await api("/documents");
    $("docs").replaceChildren(...(docs.length ? docs.map((d) => el("div", { className: "fake" }, el("div", { className: "row" }, el("span", {}, d.name), el("a", { className: "btn light", href: `/viewer?id=${d.id}`, ariaLabel: `Open ${d.name}` }, "Open")))) : [el("p", { className: "muted" }, "No documents yet.")]));
  } catch (e) { $("docs").replaceChildren(problem(e)); }
}
async function log() {
  try {
    const rows = await api("/reveals");
    $("log").replaceChildren(rows.length ? el("div", { className: "scroll" }, el("table", { className: "data" }, el("tr", {}, ["When", "Viewer", "Document", "Hidden value"].map((h) => el("th", { scope: "col" }, h))),
      rows.map((r) => el("tr", {}, [when(r.created_at), r.viewer_name, r.document || "Removed", `Number ${r.field}`].map((c) => el("td", {}, c)))))) : el("p", { className: "muted" }, "Nobody has revealed a value yet."));
  } catch (e) { $("log").replaceChildren(problem(e)); }
}
list();
asAdmin(log);
