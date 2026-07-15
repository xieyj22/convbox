import { contextBridge } from 'electron'
// Real API is added in Task 7; placeholder keeps the app booting.
contextBridge.exposeInMainWorld('convbox', { ready: true })
