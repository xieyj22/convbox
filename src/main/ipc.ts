import { ipcMain, dialog, BrowserWindow } from 'electron'
import { statSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import * as svc from './task-service'
import { listEntries, classifyPaths } from './list-entries'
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

  // 点击拖拽区：分两个对话框（Windows 下 openFile+openDirectory 合用会退化成只能选文件夹）
  ipcMain.handle('dialog:pickFiles', async () => {
    const win = getMainWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: '选择文件',
      properties: ['openFile', 'multiSelections']
    })
    return res.canceled ? [] : res.filePaths
  })

  ipcMain.handle('dialog:listFiles', (_e, folder: string, recursive: boolean) =>
    listEntries(folder, recursive))
  ipcMain.handle('dialog:classifyPaths', (_e, paths: string[]) => classifyPaths(paths))

  ipcMain.handle('dialog:pickFolder', async () => {
    const win = getMainWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: '选择文件夹',
      properties: ['openDirectory']
    })
    if (res.canceled) return []
    const out: string[] = []
    for (const p of res.filePaths) {
      try {
        for (const name of readdirSync(p)) {
          const fp = join(p, name)
          if (statSync(fp).isFile()) out.push(fp)
        }
      } catch {
        /* skip unreadable */
      }
    }
    return out
  })

  // forward core progress events to the renderer
  svc.onProgress(e => getMainWindow()?.webContents.send('conv:progress', e))
}
