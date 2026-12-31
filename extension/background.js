const API = "http://localhost:8000";
const KEY = "demo-key"; // must match DEMO_KEY in backend/.env

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const routes = {
    risk: () => fetch(`${API}/tool-risk?domain=${encodeURIComponent(msg.domain)}`, { headers: { "x-key": KEY } }),
    alert: () => post("/alerts", msg.body),
    check: () => post("/check-masked", { masked_text: msg.text }),
  };
  routes[msg.kind]()
    .then((r) => (r.ok ? r.json() : null))
    .then(reply)
    .catch(() => reply(null));
  return true;
});

function post(path, body) {
  return fetch(API + path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-key": KEY },
    body: JSON.stringify(body),
  });
}
