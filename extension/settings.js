// Settings shared by the page script, popup, options and background worker.
var incognitiaaSettings = {
  defaults: { enabled: true, backend: "http://localhost:8000", demoKey: "demo-key", team: "Sales",
    clients: ["Acme", "Globex", "Initech"], projects: ["Project Falcon"], relaxed: [] },
  load() { return chrome.storage.local.get(this.defaults); },
};
