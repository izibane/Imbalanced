import { app, BrowserWindow, ipcMain, protocol } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Windows toasts are dropped unless this is set before any window opens.
if (process.platform === "win32") {
  app.setAppUserModelId("app.imbalanced.compressor");
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
};

function distRoot() {
  return path.join(__dirname, "..", "dist-shell");
}

function appTitle() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
    if (typeof pkg.version === "string" && pkg.version) return `Imbalanced ${pkg.version}`;
  } catch {
    // The window still opens if the packaged manifest cannot be read.
  }
  return "Imbalanced";
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1040,
    height: 820,
    minWidth: 360,
    minHeight: 560,
    backgroundColor: "#141218",
    autoHideMenuBar: true,
    show: false,
    title: appTitle(),
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.once("ready-to-show", () => window.show());
  window.loadURL("app://local/index.html");
}

ipcMain.handle("imbalanced-write", async (_event, name, bytes, append) => {
  const safe = String(name ?? "").replace(/[\\/]/g, "_").replace(/\0/g, "") || "imbalanced.bin";
  const root = path.join(app.getPath("documents"), "Imbalanced");
  fs.mkdirSync(root, { recursive: true });
  const file = path.join(root, safe);
  const body = Buffer.from(bytes);
  if (append) fs.appendFileSync(file, body);
  else fs.writeFileSync(file, body);
  return file;
});

app.whenReady().then(() => {
  const root = path.resolve(distRoot());
  protocol.handle("app", (request) => {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/" || rel === "") rel = "/index.html";
    const filePath = path.resolve(root, rel.replace(/^[/\\]+/, ""));
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      return new Response("Forbidden", { status: 403 });
    }
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return new Response("Not found", { status: 404 });
    }
    const body = fs.readFileSync(filePath);
    const type = TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    return new Response(body, { headers: { "content-type": type } });
  });
  createWindow();
});

app.on("window-all-closed", () => {
  app.quit();
});
