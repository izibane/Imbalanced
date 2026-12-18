import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("imbalanced", {
  write(name, bytes, append) {
    return ipcRenderer.invoke("imbalanced-write", name, bytes, Boolean(append));
  },
});
