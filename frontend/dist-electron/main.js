"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = __importDefault(require("node:crypto"));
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
const HOST = "127.0.0.1";
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL ?? "http://127.0.0.1:5173";
const HEALTH_TIMEOUT_MS = 15_000;
const HEALTH_POLL_MS = 200;
let backendProcess = null;
let backendConfig = null;
let mainWindow = null;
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
            throw new Error(`Le backend Python s'est arrêté prématurément (code ${backendProcess.exitCode}).`);
        }
        if (await checkHealthOnce(port, token)) {
            return;
        }
        await new Promise((r) => setTimeout(r, HEALTH_POLL_MS));
    }
    throw new Error("Délai dépassé en attendant GET /health du backend local.");
}
async function startBackend() {
    const port = await findFreePort();
    const token = node_crypto_1.default.randomBytes(32).toString("hex");
    if (electron_1.app.isPackaged) {
        const backendDir = node_path_1.default.join(process.resourcesPath, "backend");
        const backendExe = node_path_1.default.join(backendDir, "mt5dash-backend.exe");
        backendProcess = (0, node_child_process_1.spawn)(backendExe, ["--port", String(port), "--token", token], {
            cwd: backendDir,
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"],
        });
    }
    else {
        // dist-electron/main.js -> frontend/ -> racine du projet
        const repoRoot = node_path_1.default.resolve(__dirname, "..", "..");
        const pythonExe = node_path_1.default.join(repoRoot, ".venv", "Scripts", "python.exe");
        const backendEntry = node_path_1.default.join(repoRoot, "backend", "app", "main.py");
        const backendRoot = node_path_1.default.join(repoRoot, "backend");
        backendProcess = (0, node_child_process_1.spawn)(pythonExe, [backendEntry, "--port", String(port), "--token", token], {
            cwd: backendRoot,
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"],
            env: {
                ...process.env,
                PYTHONPATH: backendRoot,
            },
        });
    }
    backendProcess.stderr?.on("data", (chunk) => {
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
function stopBackend() {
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
        backgroundColor: "#0b0f17",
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
electron_1.app.whenReady().then(async () => {
    try {
        backendConfig = await startBackend();
        mainWindow = createMainWindow();
    }
    catch (error) {
        console.error("Erreur au démarrage de MT5Dash:", error);
        stopBackend();
        electron_1.app.quit();
    }
});
electron_1.app.on("before-quit", () => {
    stopBackend();
});
electron_1.app.on("window-all-closed", () => {
    stopBackend();
    electron_1.app.quit();
});
process.on("exit", () => {
    stopBackend();
});
