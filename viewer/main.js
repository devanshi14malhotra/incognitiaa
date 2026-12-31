// Desktop viewer: shows only the viewer page, and asks the system to hide it from screen capture.
const { app, BrowserWindow, Menu, session } = require("electron");

const ORIGIN = new URL(process.env.INCOGNITIAA_URL || "http://localhost:8000").origin;
const PAGE = `${ORIGIN}/viewer`;
const allowed = (url) => { try { const u = new URL(url); return u.origin === ORIGIN && u.pathname === "/viewer"; } catch { return false; } };

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  const win = new BrowserWindow({
    width: 960, height: 760, title: "Incognitiaa viewer", backgroundColor: "#faf8f3",
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false, spellcheck: false },
  });
  win.setContentProtection(true); // blocks most screen capture on Windows and macOS, not a camera
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => { if (!allowed(event.url)) event.preventDefault(); });
  win.webContents.on("did-fail-load", (_e, _code, _text, url, isMain) => {
    if (isMain && !url.startsWith("data:")) win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent("<title>Incognitiaa viewer</title><body style='font:18px sans-serif;padding:40px'><h1>The server is not running</h1><p>Start the Incognitiaa backend, then open this app again.</p>"));
  });
  win.loadURL(PAGE);
});
app.on("window-all-closed", () => app.quit());
