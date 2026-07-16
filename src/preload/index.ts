import { contextBridge, ipcRenderer } from 'electron'
import type { ConvboxApi } from '../shared/api'

const api: ConvboxApi = {
  supportedTargets: (srcExt) => ipcRenderer.invoke('conv:supportedTargets', srcExt),
  addTask: (inputPath, sourceExt, targets) =>
    ipcRenderer.invoke('conv:addTask', inputPath, sourceExt, targets),
  snapshot: () => ipcRenderer.invoke('conv:snapshot'),
  clearTerminal: () => ipcRenderer.invoke('conv:clearTerminal'),
  clearAll: () => ipcRenderer.invoke('conv:clearAll'),
  openPath: (path) => ipcRenderer.invoke('shell:openPath', path),
  cancel: (id) => ipcRenderer.invoke('conv:cancel', id),
  retry: (id) => ipcRenderer.invoke('conv:retry', id),
  pause: () => ipcRenderer.invoke('conv:pause'),
  resume: () => ipcRenderer.invoke('conv:resume'),
  setConcurrency: (n) => ipcRenderer.invoke('conv:setConcurrency', n),
  setOutDir: (dir) => ipcRenderer.invoke('conv:setOutDir', dir),
  setOverwrite: (v) => ipcRenderer.invoke('conv:setOverwrite', v),
  chooseDirectory: () => ipcRenderer.invoke('dialog:chooseDirectory'),
  pickFiles: () => ipcRenderer.invoke('dialog:pickFiles'),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  listFiles: (folder, recursive) => ipcRenderer.invoke('dialog:listFiles', folder, recursive),
  classifyPaths: (paths) => ipcRenderer.invoke('dialog:classifyPaths', paths),
  onProgress: (cb) => {
    const handler = (_e: unknown, p: import('../core/types').ProgressEvent): void => cb(p)
    ipcRenderer.on('conv:progress', handler)
    return () => ipcRenderer.removeListener('conv:progress', handler)
  }
}

contextBridge.exposeInMainWorld('convbox', api)
