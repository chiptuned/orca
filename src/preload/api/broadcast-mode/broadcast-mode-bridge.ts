import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'
import { subscribeToIpc } from '../subscribe-to-ipc'

export const broadcastModeApi = {
  getRuntimeContext: () => ipcRenderer.invoke('broadcastMode:getRuntimeContext'),
  findKnownSecretMatches: (texts: string[]) =>
    ipcRenderer.invoke('broadcastMode:findKnownSecretMatches', texts),
  onRuntimeContextChanged: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    return subscribeToIpc('broadcastMode:runtimeContextChanged', listener)
  }
} satisfies NonNullable<PreloadApi['broadcastMode']>
