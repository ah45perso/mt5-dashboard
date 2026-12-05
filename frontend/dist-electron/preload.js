"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
electron_1.contextBridge.exposeInMainWorld("mt5dash", {
    getBackendConfig: () => electron_1.ipcRenderer.invoke("mt5dash:get-backend-config"),
    selectWallpaper: () => electron_1.ipcRenderer.invoke("mt5dash:select-wallpaper"),
    getWallpaper: () => electron_1.ipcRenderer.invoke("mt5dash:get-wallpaper"),
    clearWallpaper: () => electron_1.ipcRenderer.invoke("mt5dash:clear-wallpaper"),
    openMt5DownloadPage: () => electron_1.ipcRenderer.invoke("mt5dash:open-mt5-download"),
});
