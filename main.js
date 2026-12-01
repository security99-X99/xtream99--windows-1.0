// Desktop wrapper (Electron). Loads the app's web files with web security off so the app can talk to any
// Xtream/M3U server (no CORS / mixed-content limits). Updates: see updater.js (signed, hash-checked).
const { app, BrowserWindow, shell, ipcMain } = require("electron");
const path = require("path"), fs = require("fs");
const U = require("./updater");
let win = null, updating = false;

function apiBase() {
  try { const m = /X99_API\s*=\s*["']([^"']*)["']/.exec(fs.readFileSync(path.join(__dirname, "config.js"), "utf8")); return m ? m[1] : ""; } catch (e) { return ""; }
}
function publicKey() { try { return fs.readFileSync(path.join(__dirname, "release-public.pem"), "utf8"); } catch (e) { return ""; } }
function webDir() { return U.resolveDir(app.getPath("userData"), __dirname); }

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 420, minHeight: 600,
    title: "X99", icon: path.join(__dirname, "icon-512.png"), backgroundColor: "#0b0e1a", autoHideMenuBar: true,
    webPreferences: { webSecurity: false, contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, "preload.js") }
  });
  win.loadFile(path.join(webDir(), "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
}
function idle() {
  return win.webContents.executeJavaScript('(function(){var v=document.getElementById("vid");return !v||v.paused||v.ended||!v.getAttribute("src")})()').catch(() => true);
}
async function applyWhenIdle(r) {
  for (let i = 0; i < 60; i++) {                                   // wait up to ~2 hours for playback to stop
    if (!win || win.isDestroyed()) return;
    if (await idle()) {
      win.webContents.once("did-finish-load", () => win.webContents.executeJavaScript("window.__x99Updated&&window.__x99Updated(" + JSON.stringify(String(r.version || "")) + ")").catch(() => {}));
      win.loadFile(path.join(r.dir, "index.html")); return;
    }
    await new Promise(res => setTimeout(res, 120000));
  }
}
async function runUpdate() {
  if (updating) return { updated: false }; updating = true;
  try {
    const r = await U.checkAndStage({ api: apiBase(), userDir: app.getPath("userData"), bundledDir: __dirname, publicKeyPem: publicKey() });
    if (r.status === "staged") { applyWhenIdle(r); return { updated: true, version: r.version }; }
    return { updated: false, status: r.status };
  } catch (e) { return { updated: false, status: "error" }; } finally { updating = false; }
}
ipcMain.handle("x99:update", () => runUpdate());
app.whenReady().then(() => {
  createWindow();
  setTimeout(runUpdate, 5000);
  setInterval(runUpdate, 6 * 3600 * 1000);
});
app.on("window-all-closed", () => app.quit());
