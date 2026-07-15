import { app, BrowserWindow, Menu } from 'electron'
import { join } from 'node:path'
import { createEngine } from '../core'
import { registerIpc } from './ipc'
import { initEngine } from './task-service'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    title: 'ConvBox',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null) // 移除默认 File/Edit/View 菜单栏
  const baseDir = app.isPackaged ? process.resourcesPath : app.getAppPath()
  const { registry, queue } = createEngine({}, baseDir)
  initEngine(registry, queue)
  registerIpc(() => mainWindow)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
