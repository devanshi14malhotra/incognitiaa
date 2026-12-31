// Shows a document with its secrets as stars. The values are never sent to this page.
for (const type of ["copy", "cut", "contextmenu", "dragstart", "selectstart"]) $("paper").addEventListener(type, (e) => e.preventDefault());
document.addEventListener("copy", (e) => { if (!$("paper").hidden) e.preventDefault(); });

api("/documents").then((docs) => {
  $("which").append(...docs.map((d) => el("option", { value: d.id }, d.name)));
  const wanted = new URLSearchParams(location.search).get("id");
  if (docs.some((d) => String(d.id) === wanted)) $("which").value = wanted;
}).catch((e) => ($("problem").textContent = e.message));

$("enter").onsubmit = async (event) => {
  event.preventDefault();
  $("problem").textContent = "";
  try {
    const doc = await api(`/documents/${$("which").value}`), viewer = $("who").value.trim();
    $("title").textContent = doc.name;
    $("hint").textContent = "Values shown as ***** are hidden. They can be read only in the protected window, with a reveal key.";
    $("doc").replaceChildren(...doc.parts.map((p) => p.text ?? el("span", { className: "secret", title: `Hidden ${TYPES[p.type].toLowerCase()}` }, "*****")));
    $("watermark").replaceChildren(...Array.from({ length: 60 }, () => el("span", {}, `${viewer} · ${new Date().toLocaleString()}`)));
    $("ask").hidden = true;
    $("paper").hidden = false;
    $("close").focus();
  } catch (e) { $("problem").textContent = e.message; }
};
onPress($("window"), $("problem"), async () => { await openWindow($("which").value); $("problem").textContent = "Opening in its own window."; });
$("close").onclick = () => { $("doc").replaceChildren(); $("paper").hidden = true; $("ask").hidden = false; $("who").focus(); };
