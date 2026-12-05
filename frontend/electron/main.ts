import { app, BrowserWindow, dialog, ipcMain, session, shell } from "electron";
import { ChildProcess, spawn } from "node:child_process";
import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import path from "node:path";

interface BackendConfig {
  baseUrl: string;
  token: string;
}

interface WallpaperResult {
  dataUrl: string;
  filename: string;
}

interface BackendLaunchSpec {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
}

const WALLPAPER_EXTENSIONS: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

const HOSTILE_PYTHON_ENV_KEYS = [
  "PYTHONHOME",
  "PYTHONPATH",
  "PYTHONSTARTUP",
  "PYTHONUSERBASE",
  "PYTHONEXECUTABLE",
  "VIRTUAL_ENV",
  "CONDA_PREFIX",
  "CONDA_DEFAULT_ENV",
  "CONDA_PYTHON_EXE",
  "PIP_REQUIRE_VIRTUALENV",
];

const HOST = "127.0.0.1";
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL ?? "http://127.0.0.1:5173";
const MT5_OFFICIAL_DOWNLOAD_URL = "https://www.metatrader5.com/fr/download";
const HEALTH_TIMEOUT_MS = 15_000;
const HEALTH_POLL_MS = 200;
const MAX_WATCHDOG_RESTARTS_PER_MIN = 5;

let backendProcess: ChildProcess | null = null;
let backendConfig: BackendConfig | null = null;
let activePort: number | null = null;
let activeToken: string | null = null;
let isQuitting = false;
let restartTimestamps: number[] = [];
let watchdogTimer: NodeJS.Timeout | null = null;
let mainWindow: BrowserWindow | null = null;
let lastBackendErrors: string[] = [];

function buildSanitizedBackendEnv(
  extra?: Record<string, string>
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of HOSTILE_PYTHON_ENV_KEYS) {
    delete env[key];
  }
  env.PYTHONNOUSERSITE = "1";
  env.PYTHONUTF8 = "1";
  env.PYTHONDONTWRITEBYTECODE = "1";
  if (extra) {
    Object.assign(env, extra);
  }
  return env;
}

function resolveBackendLaunchSpec(port: number, token: string): BackendLaunchSpec {
  const cliArgs = ["--port", String(port), "--token", token];

  if (app.isPackaged) {
    const backendDir = path.join(process.resourcesPath, "backend");
    const backendExe = path.join(backendDir, "mt5dash-backend.exe");
    if (!fsSync.existsSync(backendExe)) {
      throw new Error(
        `Le backend autonome est introuvable (${backendExe}). Réinstallez MT5Dash.`
      );
    }
    return {
      command: backendExe,
      args: cliArgs,
      cwd: backendDir,
      env: buildSanitizedBackendEnv(),
    };
  }

  // Mode développement : dist-electron/main.js -> frontend/ -> racine du projet
  const repoRoot = path.resolve(__dirname, "..", "..");
  const bundledDir = path.join(repoRoot, "backend", "dist", "mt5dash-backend");
  const bundledExe = path.join(bundledDir, "mt5dash-backend.exe");
  const pythonExe = path.join(repoRoot, ".venv", "Scripts", "python.exe");
  const backendRoot = path.join(repoRoot, "backend");
  const backendEntry = path.join(backendRoot, "app", "main.py");

  const preferBundled = process.env.MT5DASH_USE_BUNDLED_BACKEND === "1";

  if (preferBundled && fsSync.existsSync(bundledExe)) {
    return {
      command: bundledExe,
      args: cliArgs,
      cwd: bundledDir,
      env: buildSanitizedBackendEnv(),
    };
  }

  if (fsSync.existsSync(pythonExe) && fsSync.existsSync(backendEntry)) {
    return {
      command: pythonExe,
      args: [backendEntry, ...cliArgs],
      cwd: backendRoot,
      env: buildSanitizedBackendEnv({ PYTHONPATH: backendRoot }),
    };
  }

  // Fallback autonome même en dev si .venv n'est pas installé sur la machine
  if (fsSync.existsSync(bundledExe)) {
    return {
      command: bundledExe,
      args: cliArgs,
      cwd: bundledDir,
      env: buildSanitizedBackendEnv(),
    };
  }

  throw new Error(
    "Aucun runtime backend trouvé (.venv/Scripts/python.exe ou backend/dist/mt5dash-backend/mt5dash-backend.exe)."
  );
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, HOST, () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        server.close(() => reject(new Error("Impossible de réserver un port local.")));
        return;
      }
      const { port } = address;
      server.close((err) => {
        if (err) {
          reject(err);
        } else {
          resolve(port);
        }
      });
    });
  });
}

function checkHealthOnce(port: number, token: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: HOST,
        port,
        path: "/health",
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        timeout: 1500,
      },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );

    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

async function waitForBackendHealth(port: number, token: string): Promise<void> {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (backendProcess && backendProcess.exitCode !== null) {
      const details =
        lastBackendErrors.length > 0 ? `\n\n${lastBackendErrors.join("\n")}` : "";
      throw new Error(
        `Le backend local s'est arrêté prématurément (code ${backendProcess.exitCode}).${details}`
      );
    }
    if (await checkHealthOnce(port, token)) {
      return;
    }
    await new Promise((r) => setTimeout(r, HEALTH_POLL_MS));
  }
  throw new Error("Délai dépassé en attendant GET /health du backend local.");
}

function spawnBackendProcess(port: number, token: string): void {
  const spec = resolveBackendLaunchSpec(port, token);

  lastBackendErrors = [];
  const child = spawn(spec.command, spec.args, {
    cwd: spec.cwd,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: spec.env,
  });
  backendProcess = child;

  child.stderr?.on("data", (chunk: Buffer) => {
    const line = chunk.toString("utf-8").trim();
    if (line) {
      lastBackendErrors = [...lastBackendErrors.slice(-15), line];
      console.error(`[MT5Dash backend] ${line}`);
    }
  });

  child.on("exit", (code) => {
    if (backendProcess === child) {
      backendProcess = null;
    }
    if (isQuitting || activePort === null || activeToken === null) {
      return;
    }

    const now = Date.now();
    restartTimestamps = restartTimestamps.filter((t) => now - t < 60_000);
    if (restartTimestamps.length >= MAX_WATCHDOG_RESTARTS_PER_MIN) {
      console.error(
        `[MT5Dash watchdog] Trop de redémarrages (${restartTimestamps.length}/min), arrêt du watchdog.`
      );
      return;
    }

    restartTimestamps.push(now);
    const delayMs = Math.min(4000, 500 * 2 ** (restartTimestamps.length - 1));
    console.warn(
      `[MT5Dash watchdog] Backend arrêté inopinément (code ${code ?? "?"}), redémarrage dans ${delayMs} ms...`
    );

    const portToReuse = activePort;
    const tokenToReuse = activeToken;
    watchdogTimer = setTimeout(() => {
      watchdogTimer = null;
      if (!isQuitting && backendProcess === null) {
        try {
          spawnBackendProcess(portToReuse, tokenToReuse);
        } catch (err) {
          console.error("[MT5Dash watchdog] Échec du redémarrage:", err);
        }
      }
    }, delayMs);
  });
}

async function startBackend(): Promise<BackendConfig> {
  const port = await findFreePort();
  const token = crypto.randomBytes(32).toString("hex");
  activePort = port;
  activeToken = token;

  spawnBackendProcess(port, token);
  await waitForBackendHealth(port, token);

  return {
    baseUrl: `http://${HOST}:${port}`,
    token,
  };
}

function stopBackend(): void {
  if (watchdogTimer !== null) {
    clearTimeout(watchdogTimer);
    watchdogTimer = null;
  }
  if (!backendProcess) {
    return;
  }
  const proc = backendProcess;
  backendProcess = null;

  if (proc.pid !== undefined && process.platform === "win32") {
    try {
      spawn("taskkill", ["/PID", String(proc.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } catch {
      proc.kill();
    }
  } else {
    proc.kill("SIGTERM");
  }
}

function isAllowedRequestUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (
      parsed.protocol === "file:" ||
      parsed.protocol === "data:" ||
      parsed.protocol === "blob:" ||
      parsed.protocol === "devtools:"
    ) {
      return true;
    }
    return (
      (parsed.protocol === "http:" || parsed.protocol === "ws:") &&
      parsed.hostname === HOST
    );
  } catch {
    return false;
  }
}

function configureSessionSecurity(): void {
  const defaultSession = session.defaultSession;
  defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !isAllowedRequestUrl(details.url) });
  });
}

function isAllowedNavigationUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol === "file:") {
      return true;
    }
    return parsed.protocol === "http:" && parsed.hostname === HOST;
  } catch {
    return false;
  }
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: "#060911",
    title: "MT5Dash — Statistiques & Journal de Trading",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (!isAllowedNavigationUrl(url)) {
      event.preventDefault();
    }
  });

  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  if (!app.isPackaged) {
    void win.loadURL(DEV_SERVER_URL);
  } else {
    void win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  return win;
}

ipcMain.handle("mt5dash:get-backend-config", (): BackendConfig => {
  if (!backendConfig) {
    throw new Error("Configuration du backend local indisponible.");
  }
  return backendConfig;
});

ipcMain.handle("mt5dash:open-mt5-download", async (): Promise<void> => {
  await shell.openExternal(MT5_OFFICIAL_DOWNLOAD_URL);
});

async function clearStoredWallpapers(): Promise<void> {
  const userDataDir = app.getPath("userData");
  for (const ext of Object.keys(WALLPAPER_EXTENSIONS)) {
    const candidate = path.join(userDataDir, `custom-wallpaper${ext}`);
    try {
      await fs.unlink(candidate);
    } catch {
      // File may not exist
    }
  }
}

async function readStoredWallpaper(): Promise<WallpaperResult | null> {
  const userDataDir = app.getPath("userData");
  for (const [ext, mime] of Object.entries(WALLPAPER_EXTENSIONS)) {
    const candidate = path.join(userDataDir, `custom-wallpaper${ext}`);
    try {
      const buffer = await fs.readFile(candidate);
      return {
        dataUrl: `data:${mime};base64,${buffer.toString("base64")}`,
        filename: path.basename(candidate),
      };
    } catch {
      // Try next extension
    }
  }
  return null;
}

ipcMain.handle("mt5dash:get-wallpaper", async (): Promise<WallpaperResult | null> => {
  return readStoredWallpaper();
});

ipcMain.handle("mt5dash:clear-wallpaper", async (): Promise<void> => {
  await clearStoredWallpapers();
});

ipcMain.handle(
  "mt5dash:select-wallpaper",
  async (): Promise<WallpaperResult | null> => {
    const options: Electron.OpenDialogOptions = {
      title: "Choisir un fond d'écran local",
      properties: ["openFile"],
      filters: [
        { name: "Images (PNG, JPG, WEBP)", extensions: ["png", "jpg", "jpeg", "webp"] },
      ],
    };

    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const sourcePath = result.filePaths[0];
    const ext = path.extname(sourcePath).toLowerCase();
    const mime = WALLPAPER_EXTENSIONS[ext];
    if (!mime) {
      return null;
    }

    await clearStoredWallpapers();
    const targetPath = path.join(app.getPath("userData"), `custom-wallpaper${ext}`);
    await fs.copyFile(sourcePath, targetPath);
    const buffer = await fs.readFile(targetPath);

    return {
      dataUrl: `data:${mime};base64,${buffer.toString("base64")}`,
      filename: path.basename(sourcePath),
    };
  }
);

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  isQuitting = true;
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      configureSessionSecurity();
      backendConfig = await startBackend();
      mainWindow = createMainWindow();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Erreur inconnue au démarrage du backend local.";
      console.error("Erreur au démarrage de MT5Dash:", message);
      dialog.showErrorBox("MT5Dash — Erreur de démarrage", message);
      isQuitting = true;
      stopBackend();
      app.quit();
    }
  });
}

app.on("before-quit", () => {
  isQuitting = true;
  stopBackend();
});

app.on("window-all-closed", () => {
  isQuitting = true;
  stopBackend();
  app.quit();
});

process.on("exit", () => {
  isQuitting = true;
  stopBackend();
});
