import { contextBridge, ipcRenderer } from "electron";

export interface BackendConfig {
  baseUrl: string;
  token: string;
}

export interface WallpaperResult {
  dataUrl: string;
  filename: string;
}

contextBridge.exposeInMainWorld("mt5dash", {
  getBackendConfig: (): Promise<BackendConfig> =>
    ipcRenderer.invoke("mt5dash:get-backend-config"),
  selectWallpaper: (): Promise<WallpaperResult | null> =>
    ipcRenderer.invoke("mt5dash:select-wallpaper"),
  getWallpaper: (): Promise<WallpaperResult | null> =>
    ipcRenderer.invoke("mt5dash:get-wallpaper"),
  clearWallpaper: (): Promise<void> =>
    ipcRenderer.invoke("mt5dash:clear-wallpaper"),
  openMt5DownloadPage: (): Promise<void> =>
    ipcRenderer.invoke("mt5dash:open-mt5-download"),
});
