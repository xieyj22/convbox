import { ipcMain, dialog, BrowserWindow } from 'electron'
import * as svc from './task-service'
import type { TargetSpec } from '../core'

export function registerIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle('conv:supportedTargets', (_e, srcExt: string) => svc.supportedTargets(srcExt))
  ipcMain.handle('conv:addTask', (_e, inputPath: string, sourceExt: string, targets: TargetSpec[]) =>
    svc.addTask(inputPath, sourceExt, targets))
  ipcMain.handle('conv:snapshot', () => svc.snapshot())
  ipcMain.handle('conv:cancel', (_e, id: string) => svc.cancel(id))
  ipcMain.handle('conv:retry', (_e, id: string) => svc.retry(id))
  ipcMain.handle('conv:pause', () => svc.pause())
  ipcMain.handle('conv:resume', () => svc.resume())
  ipcMain.handle('conv:setConcurrency', (_e, n: number) => svc.setConcurrency(n))
  ipcMain.handle('conv:setOutDir', (_e, dir?: string) => svc.setOutDir(dir))
  ipcMain.handle('conv:setOverwrite', (_e, v: boolean) => svc.setOverwrite(v))

  ipcMain.handle('dialog:chooseDirectory', async () => {
    const win = getMainWindow()
    const res = await dialog.showOpenDialog(win!, { properties: ['openDirectory'] })
    return res.canceled ? null : res.filePaths[0]
  })

  // forward core progress events to the renderer
  svc.onProgress(e => getMainWindow()?.webContents.send('conv:progress', e))
}
