import { app, BrowserWindow, Menu } from 'electron'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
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
  // dev / direct launch: out/main/index.js → ../.. = project root (holds vendor/).
  // getAppPath() returns the script dir when launched as `electron out/main/index.js`, not the root.
  const baseDir = app.isPackaged
    ? process.resourcesPath
    : join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  // html→pdf：隐藏窗口加载本地 HTML 后打印为 PDF（复用 Electron，无需外部 chromium）
  const printHtmlToPdf = async (htmlPath: string): Promise<Buffer> => {
    const win = new BrowserWindow({ show: false })
    try {
      await win.loadFile(htmlPath)
      const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true })
      return Buffer.from(pdf)
    } finally {
      win.destroy()
    }
  }
  const { registry, queue } = createEngine({}, baseDir, printHtmlToPdf)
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
