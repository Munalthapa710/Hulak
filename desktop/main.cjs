const { app, BrowserWindow, Menu, dialog, session } = require("electron");
const path = require("node:path");
const { APP_URL, allowedNavigation, allowedPopup } = require("./policy.cjs");

let mainWindow;
let offlinePrompt = false;

function secureWindowOptions() {
  return {
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  };
}

function guardContents(contents) {
  const guard = (event, url) => {
    if (!allowedNavigation(url)) event.preventDefault();
  };
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  contents.setWindowOpenHandler(({ url }) =>
    allowedPopup(url)
      ? {
          action: "allow",
          overrideBrowserWindowOptions: {
            ...secureWindowOptions(),
            width: 540,
            height: 720,
            autoHideMenuBar: true,
          },
        }
      : { action: "deny" },
  );
  contents.on("did-create-window", (child) => guardContents(child.webContents));
}

function createWindow() {
  const win = new BrowserWindow({
    ...secureWindowOptions(),
    title: "Hulak",
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: "#1e1e1e",
    icon: path.join(__dirname, "icon.png"),
    show: false,
    autoHideMenuBar: true,
  });
  mainWindow = win;
  guardContents(win.webContents);
  win.once("ready-to-show", () => win.show());
  win.on("closed", () => { if (mainWindow === win) mainWindow = null; });
  win.webContents.on("did-fail-load", async (_event, code, _description, _url, isMainFrame) => {
    if (!isMainFrame || code === -3 || offlinePrompt || win.isDestroyed()) return;
    offlinePrompt = true;
    win.show();
    const { response } = await dialog.showMessageBox(win, {
      type: "warning",
      title: "Unable to open Hulak",
      message: "Hulak could not connect to the workspace.",
      detail: "Check your internet connection and try again.",
      buttons: ["Try again", "Close"],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    offlinePrompt = false;
    if (win.isDestroyed()) return;
    if (response === 0) win.loadURL(APP_URL);
    else win.close();
  });
  win.loadURL(APP_URL);
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: "View", submenu: [{ role: "reload" }, { role: "forceReload" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "togglefullscreen" }] },
    { role: "windowMenu" },
  ]));
  createWindow();
  app.on("activate", () => { if (!mainWindow) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
