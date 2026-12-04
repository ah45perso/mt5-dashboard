import { app, BrowserWindow, ipcMain } from "electron";
import { ChildProcess, spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import path from "node:path";

interface BackendConfig {
  baseUrl: string;
  token: string;
}

const HOST = "127.0.0.1";
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL ?? "http://127.0.0.1:5173";
const HEALTH_TIMEOUT_MS = 15_000;
const HEALTH_POLL_MS = 200;

let backendProcess: ChildProcess | null = null;
let backendConfig: BackendConfig | null = null;
let mainWindow: BrowserWindow | null = null;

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
      throw new Error(
        `Le backend Python s'est arrêté prématurément (code ${backendProcess.exitCode}).`
      );
    }
    if (await checkHealthOnce(port, token)) {
      return;
    }
    await new Promise((r) => setTimeout(r, HEALTH_POLL_MS));
  }
  throw new Error("Délai dépassé en attendant GET /health du backend local.");
}

async function startBackend(): Promise<BackendConfig> {
  const port = await findFreePort();
  const token = crypto.randomBytes(32).toString("hex");

  if (app.isPackaged) {
    const backendDir = path.join(process.resourcesPath, "backend");
    const backendExe = path.join(backendDir, "mt5dash-backend.exe");

    backendProcess = spawn(
      backendExe,
      ["--port", String(port), "--token", token],
      {
        cwd: backendDir,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      }
    );
  } else {
    // dist-electron/main.js -> frontend/ -> racine du projet
    const repoRoot = path.resolve(__dirname, "..", "..");
    const pythonExe = path.join(repoRoot, ".venv", "Scripts", "python.exe");
    const backendEntry = path.join(repoRoot, "backend", "app", "main.py");
    const backendRoot = path.join(repoRoot, "backend");

    backendProcess = spawn(
      pythonExe,
      [backendEntry, "--port", String(port), "--token", token],
      {
        cwd: backendRoot,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          PYTHONPATH: backendRoot,
        },
      }
    );
  }

  backendProcess.stderr?.on("data", (chunk: Buffer) => {
    const line = chunk.toString("utf-8").trim();
    if (line) {
      console.error(`[MT5Dash backend] ${line}`);
    }
  });

  backendProcess.on("exit", () => {
    backendProcess = null;
  });

  await waitForBackendHealth(port, token);

  return {
    baseUrl: `http://${HOST}:${port}`,
    token,
  };
}

function stopBackend(): void {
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
    backgroundColor: "#0b0f17",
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

app.whenReady().then(async () => {
  try {
    backendConfig = await startBackend();
    mainWindow = createMainWindow();
  } catch (error) {
    console.error("Erreur au démarrage de MT5Dash:", error);
    stopBackend();
    app.quit();
  }
});

app.on("before-quit", () => {
  stopBackend();
});

app.on("window-all-closed", () => {
  stopBackend();
  app.quit();
});

process.on("exit", () => {
  stopBackend();
});
