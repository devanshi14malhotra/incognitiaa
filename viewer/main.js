const { app, BrowserWindow, Menu } = require("electron");

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({ width: 800, height: 600, webPreferences: { devTools: false } });
  win.setContentProtection(true); // hides the window from most screen captures
  win.loadURL("http://localhost:8000/viewer");
});
app.on("window-all-closed", () => app.quit());
