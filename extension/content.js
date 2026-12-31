window.addEventListener("paste", (event) => {
  const text = event.clipboardData?.getData("text/plain");
  if (!text) return;
  const result = scan(text);
  if (!result.severity) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  warn(text, result, event.composedPath()[0]);
}, true);

function warn(original, result, target) {
  document.getElementById("incognitiaa-root")?.remove();
  const domain = location.hostname;
  const host = document.createElement("div");
  host.id = "incognitiaa-root";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `<style>
    .veil{position:fixed;inset:0;z-index:2147483647;background:#14122199;display:grid;place-items:center;font:15px/1.5 system-ui,sans-serif}
    .box{background:#faf8f3;color:#1d1b2e;width:min(440px,92vw);max-height:90vh;overflow:auto;padding:22px;border-radius:16px;border-top:10px solid #1d1b2e}
    h2{margin:0 0 4px;font-size:20px} pre{white-space:pre-wrap;background:#eeedf8;padding:10px;max-height:140px;overflow:auto}
    button{font:inherit;padding:8px 12px;margin:4px 6px 0 0;border:1px solid #3d35b0;background:#fff;color:#3d35b0;border-radius:999px;cursor:pointer}
    .main{background:#3d35b0;color:#fff} a{color:#3d35b0}
  </style><div class="veil"><div class="box" role="dialog" aria-label="Incognitiaa warning">
    <h2></h2><div id="why"></div><pre></pre><p id="tool">Checking this tool's data policy…</p><p id="deep"></p>
    <button class="main" id="safe">Paste a safer version</button><button id="check">Check masked text in the cloud</button>
    <button id="orig">Paste original</button><button id="cancel">Don’t paste</button>
  </div></div>`;
  const $ = (s) => root.querySelector(s);
  $("h2").textContent = `This has private information (${result.severity} risk)`;
  $("#why").textContent = `Found: ${result.types.join(", ").replace("_", " ")}. ${result.reason}`;
  $("pre").textContent = result.safe;
  if (result.severity === "high") $("#orig").remove();
  document.documentElement.append(host);
  $("#safe").focus();

  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);
  send({ kind: "risk", domain }).then((r) => {
    $("#tool").textContent = r ? `${r.simulated ? "Simulated. " : ""}${domain}: ${r.verdict}. ${r.reason} ` : "Tool policy unknown (server unreachable).";
    if (r?.source_url?.startsWith("https://")) {
      const a = Object.assign(document.createElement("a"), { href: r.source_url, textContent: "Source", target: "_blank", rel: "noreferrer" });
      $("#tool").append(a);
    }
  });

  function finish(action, insert) {
    host.remove();
    if (insert) { target.focus(); document.execCommand("insertText", false, insert); }
    for (const type of result.types) send({ kind: "alert", body: { type, domain, severity: result.severity, action } });
  }
  $("#safe").onclick = () => finish("masked", result.safe);
  $("#cancel").onclick = () => finish("cancelled");
  if ($("#orig")) $("#orig").onclick = () => finish("original", original);
  $("#check").onclick = async () => {
    $("#deep").textContent = "Checking the masked text shown above…";
    const r = await send({ kind: "check", text: result.safe });
    $("#deep").textContent = !r || !r.available ? "Cloud check unavailable."
      : r.simulated ? "Simulated check: no real analysis was done." : r.misses.length ? `Also review: ${r.misses.join("; ")}` : "Nothing more found. This is not a guarantee.";
  };
}
