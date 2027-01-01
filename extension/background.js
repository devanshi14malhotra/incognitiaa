// The only part of the extension that uses the network. Every request is written to a
// log the user can read in the popup. The log lives in memory and goes when Chrome closes.
importScripts("settings.js");

const ROUTES = {
  risk: (m) => ["GET", `/tool-risk?domain=${encodeURIComponent(m.domain)}`],
  check: (m) => ["POST", "/check-masked", { masked_text: m.text }],
  alert: (m) => ["POST", "/alerts", m.body],
  report: (m) => ["POST", "/reports", m.body],
};

let writing = Promise.resolve();
function log(entry) { // one at a time, so entries are never lost
  writing = writing.then(async () => {
    const { sent = [] } = await chrome.storage.session.get("sent");
    const at = sent.findIndex((e) => e.id === entry.id);
    if (at >= 0) sent[at] = entry; else sent.unshift(entry);
    await chrome.storage.session.set({ sent: sent.slice(0, 50) });
  }).catch(() => {});
  return writing;
}

async function send(msg) {
  const { backend, demoKey, team } = await incognitiaaSettings.load();
  if (msg.kind === "alert" || msg.kind === "report") msg.body.team = team;
  const [method, path, body] = ROUTES[msg.kind](msg);
  const entry = { id: crypto.randomUUID(), at: Date.now(), method, url: backend + path, body: body ? JSON.stringify(body) : "", result: "Sending" };
  await log(entry);
  try {
    const reply = await fetch(entry.url, {
      method, body: entry.body || undefined, signal: AbortSignal.timeout(65000),
      headers: { "x-key": demoKey, ...(body && { "content-type": "application/json" }) },
    });
    await log({ ...entry, result: reply.ok ? "Delivered" : `Refused (${reply.status})` });
    const answer = reply.ok ? await reply.json() : null;
    if (answer?.relaxed) await chrome.storage.local.set({ relaxed: answer.relaxed }); // what security confirmed
    return answer;
  } catch {
    await log({ ...entry, result: "Failed, server not reached" });
    return null;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(ROUTES, msg?.kind)) return;
  send(msg).then(reply, () => reply(null));
  return true;
});

// Protects tabs that were already open when the extension was installed or reloaded.
chrome.runtime.onInstalled.addListener(async () => {
  for (const { js, matches, world = "ISOLATED" } of chrome.runtime.getManifest().content_scripts) {
    for (const tab of await chrome.tabs.query({ url: matches })) {
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: js, world }).catch(() => {}); // a tab still loading gets them anyway
    }
  }
});
