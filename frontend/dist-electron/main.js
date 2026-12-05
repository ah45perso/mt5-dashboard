"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_fs_1 = __importDefault(require("node:fs"));
const promises_1 = __importDefault(require("node:fs/promises"));
const node_http_1 = __importDefault(require("node:http"));
const node_net_1 = __importDefault(require("node:net"));
const node_path_1 = __importDefault(require("node:path"));
const WALLPAPER_EXTENSIONS = {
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
let backendProcess = null;
let backendConfig = null;
let activePort = null;
let activeToken = null;
let isQuitting = false;
let restartTimestamps = [];
let watchdogTimer = null;
let mainWindow = null;
let lastBackendErrors = [];
function buildSanitizedBackendEnv(extra) {
    const env = { ...process.env };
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
function resolveBackendLaunchSpec(port, token) {
    const cliArgs = ["--port", String(port), "--token", token];
    if (electron_1.app.isPackaged) {
        const backendDir = node_path_1.default.join(process.resourcesPath, "backend");
        const backendExe = node_path_1.default.join(backendDir, "mt5dash-backend.exe");
        if (!node_fs_1.default.existsSync(backendExe)) {
            throw new Error(`Le backend autonome est introuvable (${backendExe}). Réinstallez MT5Dash.`);
        }
        return {
            command: backendExe,
            args: cliArgs,
            cwd: backendDir,
            env: buildSanitizedBackendEnv(),
        };
    }
    // Mode développement : dist-electron/main.js -> frontend/ -> racine du projet
    const repoRoot = node_path_1.default.resolve(__dirname, "..", "..");
    const bundledDir = node_path_1.default.join(repoRoot, "backend", "dist", "mt5dash-backend");
    const bundledExe = node_path_1.default.join(bundledDir, "mt5dash-backend.exe");
    const pythonExe = node_path_1.default.join(repoRoot, ".venv", "Scripts", "python.exe");
    const backendRoot = node_path_1.default.join(repoRoot, "backend");
    const backendEntry = node_path_1.default.join(backendRoot, "app", "main.py");
    const preferBundled = process.env.MT5DASH_USE_BUNDLED_BACKEND === "1";
    if (preferBundled && node_fs_1.default.existsSync(bundledExe)) {
        return {
            command: bundledExe,
            args: cliArgs,
            cwd: bundledDir,
            env: buildSanitizedBackendEnv(),
        };
    }
    if (node_fs_1.default.existsSync(pythonExe) && node_fs_1.default.existsSync(backendEntry)) {
        return {
            command: pythonExe,
            args: [backendEntry, ...cliArgs],
            cwd: backendRoot,
            env: buildSanitizedBackendEnv({ PYTHONPATH: backendRoot }),
        };
    }
    // Fallback autonome même en dev si .venv n'est pas installé sur la machine
    if (node_fs_1.default.existsSync(bundledExe)) {
        return {
            command: bundledExe,
            args: cliArgs,
            cwd: bundledDir,
            env: buildSanitizedBackendEnv(),
        };
    }
    throw new Error("Aucun runtime backend trouvé (.venv/Scripts/python.exe ou backend/dist/mt5dash-backend/mt5dash-backend.exe).");
}
function findFreePort() {
    return new Promise((resolve, reject) => {
        const server = node_net_1.default.createServer();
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
                }
                else {
                    resolve(port);
                }
            });
        });
    });
}
function checkHealthOnce(port, token) {
    return new Promise((resolve) => {
        const req = node_http_1.default.request({
            hostname: HOST,
            port,
            path: "/health",
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`,
            },
            timeout: 1500,
        }, (res) => {
            res.resume();
            resolve(res.statusCode === 200);
        });
        req.on("error", () => resolve(false));
        req.on("timeout", () => {
            req.destroy();
            resolve(false);
        });
        req.end();
    });
}
async function waitForBackendHealth(port, token) {
    const deadline = Date.now() + HEALTH_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (backendProcess && backendProcess.exitCode !== null) {
            const details = lastBackendErrors.length > 0 ? `\n\n${lastBackendErrors.join("\n")}` : "";
            throw new Error(`Le backend local s'est arrêté prématurément (code ${backendProcess.exitCode}).${details}`);
        }
        if (await checkHealthOnce(port, token)) {
            return;
        }
        await new Promise((r) => setTimeout(r, HEALTH_POLL_MS));
    }
    throw new Error("Délai dépassé en attendant GET /health du backend local.");
}
function spawnBackendProcess(port, token) {
    const spec = resolveBackendLaunchSpec(port, token);
    lastBackendErrors = [];
    const child = (0, node_child_process_1.spawn)(spec.command, spec.args, {
        cwd: spec.cwd,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: spec.env,
    });
    backendProcess = child;
    child.stderr?.on("data", (chunk) => {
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
            console.error(`[MT5Dash watchdog] Trop de redémarrages (${restartTimestamps.length}/min), arrêt du watchdog.`);
            return;
        }
        restartTimestamps.push(now);
        const delayMs = Math.min(4000, 500 * 2 ** (restartTimestamps.length - 1));
        console.warn(`[MT5Dash watchdog] Backend arrêté inopinément (code ${code ?? "?"}), redémarrage dans ${delayMs} ms...`);
        const portToReuse = activePort;
        const tokenToReuse = activeToken;
        watchdogTimer = setTimeout(() => {
            watchdogTimer = null;
            if (!isQuitting && backendProcess === null) {
                try {
                    spawnBackendProcess(portToReuse, tokenToReuse);
                }
                catch (err) {
                    console.error("[MT5Dash watchdog] Échec du redémarrage:", err);
                }
            }
        }, delayMs);
    });
}
async function startBackend() {
    const port = await findFreePort();
    const token = node_crypto_1.default.randomBytes(32).toString("hex");
    activePort = port;
    activeToken = token;
    spawnBackendProcess(port, token);
    await waitForBackendHealth(port, token);
    return {
        baseUrl: `http://${HOST}:${port}`,
        token,
    };
}
function stopBackend() {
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
            (0, node_child_process_1.spawn)("taskkill", ["/PID", String(proc.pid), "/T", "/F"], {
                windowsHide: true,
                stdio: "ignore",
            });
        }
        catch {
            proc.kill();
        }
    }
    else {
        proc.kill("SIGTERM");
    }
}
function isAllowedRequestUrl(targetUrl) {
    try {
        const parsed = new URL(targetUrl);
        if (parsed.protocol === "file:" ||
            parsed.protocol === "data:" ||
            parsed.protocol === "blob:" ||
            parsed.protocol === "devtools:") {
            return true;
        }
        return ((parsed.protocol === "http:" || parsed.protocol === "ws:") &&
            parsed.hostname === HOST);
    }
    catch {
        return false;
    }
}
function configureSessionSecurity() {
    const defaultSession = electron_1.session.defaultSession;
    defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
        callback(false);
    });
    defaultSession.webRequest.onBeforeRequest((details, callback) => {
        callback({ cancel: !isAllowedRequestUrl(details.url) });
    });
}
function isAllowedNavigationUrl(targetUrl) {
    try {
        const parsed = new URL(targetUrl);
        if (parsed.protocol === "file:") {
            return true;
        }
        return parsed.protocol === "http:" && parsed.hostname === HOST;
    }
    catch {
        return false;
    }
}
function createMainWindow() {
    const win = new electron_1.BrowserWindow({
        width: 1480,
        height: 920,
        minWidth: 1024,
        minHeight: 680,
        backgroundColor: "#060911",
        title: "MT5Dash — Statistiques & Journal de Trading",
        webPreferences: {
            preload: node_path_1.default.join(__dirname, "preload.js"),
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
    if (!electron_1.app.isPackaged) {
        void win.loadURL(DEV_SERVER_URL);
    }
    else {
        void win.loadFile(node_path_1.default.join(__dirname, "..", "dist", "index.html"));
    }
    return win;
}
electron_1.ipcMain.handle("mt5dash:get-backend-config", () => {
    if (!backendConfig) {
        throw new Error("Configuration du backend local indisponible.");
    }
    return backendConfig;
});
electron_1.ipcMain.handle("mt5dash:open-mt5-download", async () => {
    await electron_1.shell.openExternal(MT5_OFFICIAL_DOWNLOAD_URL);
});
async function clearStoredWallpapers() {
    const userDataDir = electron_1.app.getPath("userData");
    for (const ext of Object.keys(WALLPAPER_EXTENSIONS)) {
        const candidate = node_path_1.default.join(userDataDir, `custom-wallpaper${ext}`);
        try {
            await promises_1.default.unlink(candidate);
        }
        catch {
            // File may not exist
        }
    }
}
async function readStoredWallpaper() {
    const userDataDir = electron_1.app.getPath("userData");
    for (const [ext, mime] of Object.entries(WALLPAPER_EXTENSIONS)) {
        const candidate = node_path_1.default.join(userDataDir, `custom-wallpaper${ext}`);
        try {
            const buffer = await promises_1.default.readFile(candidate);
            return {
                dataUrl: `data:${mime};base64,${buffer.toString("base64")}`,
                filename: node_path_1.default.basename(candidate),
            };
        }
        catch {
            // Try next extension
        }
    }
    return null;
}
electron_1.ipcMain.handle("mt5dash:get-wallpaper", async () => {
    return readStoredWallpaper();
});
electron_1.ipcMain.handle("mt5dash:clear-wallpaper", async () => {
    await clearStoredWallpapers();
});
electron_1.ipcMain.handle("mt5dash:select-wallpaper", async () => {
    const options = {
        title: "Choisir un fond d'écran local",
        properties: ["openFile"],
        filters: [
            { name: "Images (PNG, JPG, WEBP)", extensions: ["png", "jpg", "jpeg", "webp"] },
        ],
    };
    const result = mainWindow
        ? await electron_1.dialog.showOpenDialog(mainWindow, options)
        : await electron_1.dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) {
        return null;
    }
    const sourcePath = result.filePaths[0];
    const ext = node_path_1.default.extname(sourcePath).toLowerCase();
    const mime = WALLPAPER_EXTENSIONS[ext];
    if (!mime) {
        return null;
    }
    await clearStoredWallpapers();
    const targetPath = node_path_1.default.join(electron_1.app.getPath("userData"), `custom-wallpaper${ext}`);
    await promises_1.default.copyFile(sourcePath, targetPath);
    const buffer = await promises_1.default.readFile(targetPath);
    return {
        dataUrl: `data:${mime};base64,${buffer.toString("base64")}`,
        filename: node_path_1.default.basename(sourcePath),
    };
});
const singleInstanceLock = electron_1.app.requestSingleInstanceLock();
if (!singleInstanceLock) {
    isQuitting = true;
    electron_1.app.quit();
}
else {
    electron_1.app.on("second-instance", () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) {
                mainWindow.restore();
            }
            mainWindow.focus();
        }
    });
    electron_1.app.whenReady().then(async () => {
        try {
            configureSessionSecurity();
            backendConfig = await startBackend();
            mainWindow = createMainWindow();
        }
        catch (error) {
            const message = error instanceof Error
                ? error.message
                : "Erreur inconnue au démarrage du backend local.";
            console.error("Erreur au démarrage de MT5Dash:", message);
            electron_1.dialog.showErrorBox("MT5Dash — Erreur de démarrage", message);
            isQuitting = true;
            stopBackend();
            electron_1.app.quit();
        }
    });
}
electron_1.app.on("before-quit", () => {
    isQuitting = true;
    stopBackend();
});
electron_1.app.on("window-all-closed", () => {
    isQuitting = true;
    stopBackend();
    electron_1.app.quit();
});
process.on("exit", () => {
    isQuitting = true;
    stopBackend();
});
