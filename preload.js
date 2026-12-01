const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("x99Native", { checkUpdate: () => ipcRenderer.invoke("x99:update") });
