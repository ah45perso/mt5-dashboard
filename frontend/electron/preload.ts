import { contextBridge, ipcRenderer } from "electron";

export interface BackendConfig {
  baseUrl: string;
  token: string;
}

contextBridge.exposeInMainWorld("mt5dash", {
  getBackendConfig: (): Promise<BackendConfig> =>
    ipcRenderer.invoke("mt5dash:get-backend-config"),
});
