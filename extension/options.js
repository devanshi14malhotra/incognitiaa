const $ = (id) => document.getElementById(id);
const lines = (id) => [...new Set($(id).value.split("\n").map((s) => s.trim()).filter(Boolean))];

incognitiaaSettings.load().then((s) => {
  for (const k of ["backend", "demoKey", "team"]) $(k).value = s[k];
  for (const k of ["clients", "projects"]) $(k).value = s[k].join("\n");
});

// The extension only has permission to reach this computer.
function address() {
  try {
    const url = new URL($("backend").value.trim());
    if (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) return url.origin;
  } catch { /* not an address */ }
  $("said").textContent = "The server address must start with http://localhost or http://127.0.0.1";
  return null;
}
$("form").onsubmit = async (e) => {
  e.preventDefault();
  const backend = address();
  if (!backend) return;
  await chrome.storage.local.set({ backend, demoKey: $("demoKey").value, team: $("team").value, clients: lines("clients"), projects: lines("projects") });
  $("said").textContent = "Saved.";
};
$("test").onclick = async () => {
  const backend = address();
  if (!backend) return;
  $("said").textContent = "Connecting…";
  try {
    const r = await (await fetch(`${backend}/health`)).json();
    $("said").textContent = `Connected. Tavily: ${r.tavily === "live" ? "live" : "simulated"}. Nebius: ${r.nebius === "live" ? "live" : "simulated"}.`;
  } catch { $("said").textContent = "Could not reach the server. Check that it is running."; }
};
