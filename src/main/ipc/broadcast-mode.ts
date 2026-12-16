import { ipcMain } from 'electron'
import type { Store } from '../persistence/loading-store/store'
import {
  findKnownSecretMatchesInMain,
  getSafeBroadcastRuntimeContext,
  initBroadcastModeMain
} from '../broadcast-mode/broadcast-runtime-context'

export function registerBroadcastModeHandlers(store: Store): void {
  initBroadcastModeMain(store)

  ipcMain.removeHandler('broadcastMode:getRuntimeContext')
  ipcMain.handle('broadcastMode:getRuntimeContext', () => getSafeBroadcastRuntimeContext(store))

  ipcMain.removeHandler('broadcastMode:findKnownSecretMatches')
  ipcMain.handle('broadcastMode:findKnownSecretMatches', (_event, texts: unknown) => {
    if (!Array.isArray(texts)) {
      return []
    }
    const safeTexts = texts
      .slice(0, 256)
      .map((entry) => (typeof entry === 'string' ? entry.slice(0, 32_768) : ''))
    return findKnownSecretMatchesInMain(safeTexts, store)
  })
}
