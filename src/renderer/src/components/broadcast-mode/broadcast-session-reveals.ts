import { useCallback, useSyncExternalStore } from 'react'
import { getCurrentBroadcastSettings, subscribeBroadcastMatcher } from './broadcast-mode-runtime'

const revealedFileKeys = new Set<string>()
const revealedBrowserKeys = new Set<string>()
const listeners = new Set<() => void>()
let watcherStarted = false

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

function ensureSessionResetWatcher(): void {
  if (watcherStarted) {
    return
  }
  watcherStarted = true
  let wasEnabled = getCurrentBroadcastSettings().enabled
  subscribeBroadcastMatcher(() => {
    const enabled = getCurrentBroadcastSettings().enabled
    if (wasEnabled && !enabled) {
      if (revealedFileKeys.size > 0 || revealedBrowserKeys.size > 0) {
        revealedFileKeys.clear()
        revealedBrowserKeys.clear()
        emit()
      }
    }
    wasEnabled = enabled
  })
}

function subscribeReveals(listener: () => void): () => void {
  ensureSessionResetWatcher()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useBroadcastFileRevealed(fileKey: string): [boolean, () => void] {
  const revealed = useSyncExternalStore(
    subscribeReveals,
    () => {
      ensureSessionResetWatcher()
      return fileKey !== '' && revealedFileKeys.has(fileKey)
    },
    () => false
  )
  const reveal = useCallback(() => {
    if (!fileKey || revealedFileKeys.has(fileKey)) {
      return
    }
    revealedFileKeys.add(fileKey)
    emit()
  }, [fileKey])
  return [revealed, reveal]
}

export function useBroadcastTabRevealed(tabKey: string): [boolean, () => void] {
  const revealed = useSyncExternalStore(
    subscribeReveals,
    () => {
      ensureSessionResetWatcher()
      return tabKey !== '' && revealedBrowserKeys.has(tabKey)
    },
    () => false
  )
  const reveal = useCallback(() => {
    if (!tabKey || revealedBrowserKeys.has(tabKey)) {
      return
    }
    revealedBrowserKeys.add(tabKey)
    emit()
  }, [tabKey])
  return [revealed, reveal]
}
