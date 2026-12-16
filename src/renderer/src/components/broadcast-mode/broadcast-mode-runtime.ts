import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { subscribeAppStoreKeys, useAppStoreKey } from '@/store/use-app-store-keys'
import {
  DEFAULT_BROADCAST_MODE_SETTINGS,
  normalizeBroadcastModeSettings,
  type BroadcastMatcher,
  type BroadcastModeSettings,
  type BroadcastSafeRuntimeContext,
  type RedactionSpan
} from '../../../../shared/broadcast-mode/broadcast-mode-types'
import {
  applyRedactionSpans,
  compileBroadcastMatcher,
  mergeRedactionSpans
} from '../../../../shared/broadcast-mode/broadcast-redactor'
import { knownSecretSpanCache } from './known-secret-span-cache'

const EMPTY_SAFE_CONTEXT: BroadcastSafeRuntimeContext = {
  hasKnownSecrets: false,
  localUsername: '',
  localHostname: '',
  sshHosts: []
}

export type BroadcastRuntimeSnapshot = {
  readonly revision: number
  readonly settings: BroadcastModeSettings
  readonly matcher: BroadcastMatcher
  readonly safeContext: BroadcastSafeRuntimeContext
}

let currentSettings: BroadcastModeSettings = DEFAULT_BROADCAST_MODE_SETTINGS
let currentSafeContext: BroadcastSafeRuntimeContext = EMPTY_SAFE_CONTEXT
let currentMatcher: BroadcastMatcher = compileBroadcastMatcher(currentSettings, currentSafeContext)
let revision = 0
let currentSnapshot: BroadcastRuntimeSnapshot = {
  revision,
  settings: currentSettings,
  matcher: currentMatcher,
  safeContext: currentSafeContext
}
let runtimeSyncStarted = false
const matcherListeners = new Set<() => void>()

function refreshSnapshot(): void {
  currentSnapshot = {
    revision,
    settings: currentSettings,
    matcher: currentMatcher,
    safeContext: currentSafeContext
  }
}

function emitRevision(): void {
  revision += 1
  refreshSnapshot()
  for (const listener of matcherListeners) {
    listener()
  }
}

function rebuildMatcher(): void {
  currentMatcher = compileBroadcastMatcher(currentSettings, currentSafeContext)
  knownSecretSpanCache.setActive(
    currentSettings.enabled &&
      currentSettings.matchKnownSecrets &&
      currentSettings.categories.secrets &&
      currentSafeContext.hasKnownSecrets
  )
  refreshSnapshot()
}

function syncFromStoreSettings(): boolean {
  let rawBroadcastSettings: Partial<BroadcastModeSettings> | null | undefined
  try {
    rawBroadcastSettings = useAppStore.getState().settings?.broadcastMode
  } catch {
    rawBroadcastSettings = undefined
  }
  const normalized = normalizeBroadcastModeSettings(rawBroadcastSettings)
  if (JSON.stringify(normalized) === JSON.stringify(currentSettings)) {
    return false
  }
  currentSettings = normalized
  rebuildMatcher()
  return true
}

function refreshSafeContextFromMain(): void {
  const api = typeof window !== 'undefined' ? window.api?.broadcastMode : undefined
  if (!api?.getRuntimeContext) {
    return
  }
  void api
    .getRuntimeContext()
    .then((nextContext) => {
      if (JSON.stringify(nextContext) === JSON.stringify(currentSafeContext)) {
        return
      }
      currentSafeContext = nextContext
      knownSecretSpanCache.clear()
      rebuildMatcher()
      emitRevision()
    })
    .catch(() => {
      // Renderer can initialize before main IPC handlers settle during tests.
    })
}

export function ensureBroadcastRuntimeSynced(): void {
  if (runtimeSyncStarted) {
    return
  }
  runtimeSyncStarted = true
  syncFromStoreSettings()

  knownSecretSpanCache.subscribe(() => {
    emitRevision()
  })

  try {
    subscribeAppStoreKeys(['settings'], () => {
      const wasEnabled = currentSettings.enabled
      const changed = syncFromStoreSettings()
      if (!changed) {
        return
      }
      if (!wasEnabled && currentSettings.enabled) {
        refreshSafeContextFromMain()
      }
      emitRevision()
    })
  } catch {
    // Store may be mocked or unavailable in isolated unit tests.
  }

  const api = typeof window !== 'undefined' ? window.api?.broadcastMode : undefined
  if (api?.getRuntimeContext) {
    refreshSafeContextFromMain()
  }
  if (api?.onRuntimeContextChanged) {
    api.onRuntimeContextChanged(() => {
      knownSecretSpanCache.clear()
      refreshSafeContextFromMain()
    })
  }
}

export function getCurrentBroadcastSettings(): BroadcastModeSettings {
  ensureBroadcastRuntimeSynced()
  return currentSettings
}

export function getCurrentBroadcastMatcher(): BroadcastMatcher {
  ensureBroadcastRuntimeSynced()
  return currentMatcher
}

export function getBroadcastSnapshot(): BroadcastRuntimeSnapshot {
  ensureBroadcastRuntimeSynced()
  return currentSnapshot
}

export function getBroadcastRevision(): number {
  ensureBroadcastRuntimeSynced()
  return revision
}

export function subscribeBroadcastMatcher(listener: () => void): () => void {
  ensureBroadcastRuntimeSynced()
  matcherListeners.add(listener)
  return () => {
    matcherListeners.delete(listener)
  }
}

export function findBroadcastSpansForSnapshot(
  snapshot: BroadcastRuntimeSnapshot,
  text: string
): RedactionSpan[] {
  if (!snapshot.matcher.settings.enabled || !text) {
    return []
  }
  const localSpans = snapshot.matcher.findMatches(text)
  if (
    !snapshot.settings.matchKnownSecrets ||
    !snapshot.settings.categories.secrets ||
    !snapshot.safeContext.hasKnownSecrets
  ) {
    return localSpans
  }
  const cachedKnown = knownSecretSpanCache.getCachedSpans(text)
  if (cachedKnown === null) {
    knownSecretSpanCache.requestSpans(text)
    return localSpans
  }
  return cachedKnown.length > 0 ? mergeRedactionSpans(localSpans, cachedKnown) : localSpans
}

export function findBroadcastSpansSync(text: string): RedactionSpan[] {
  return findBroadcastSpansForSnapshot(getBroadcastSnapshot(), text)
}

export function redactBroadcastTextForSnapshot(
  snapshot: BroadcastRuntimeSnapshot,
  text: string
): string {
  if (!snapshot.matcher.settings.enabled || !text) {
    return text
  }
  const spans = findBroadcastSpansForSnapshot(snapshot, text)
  if (spans.length === 0) {
    return text
  }
  return applyRedactionSpans(text, spans, 'bullets')
}

export function redactBroadcastTextSync(text: string): string {
  return redactBroadcastTextForSnapshot(getBroadcastSnapshot(), text)
}

export async function redactBroadcastTextForCopy(text: string): Promise<string> {
  ensureBroadcastRuntimeSynced()
  if (!currentMatcher.settings.enabled || !currentSettings.copyRedacted || !text) {
    return text
  }
  const localSpans = currentMatcher.findMatches(text)
  if (
    !currentSettings.matchKnownSecrets ||
    !currentSettings.categories.secrets ||
    !currentSafeContext.hasKnownSecrets
  ) {
    return localSpans.length > 0 ? applyRedactionSpans(text, localSpans, 'bullets') : text
  }
  const knownSpans = await knownSecretSpanCache.resolveSpans(text)
  const merged = mergeRedactionSpans(localSpans, knownSpans)
  return merged.length > 0 ? applyRedactionSpans(text, merged, 'bullets') : text
}

export function useBroadcastSnapshot(): BroadcastRuntimeSnapshot {
  return useSyncExternalStore(subscribeBroadcastMatcher, getBroadcastSnapshot, getBroadcastSnapshot)
}

export function useBroadcastRevision(): number {
  return useBroadcastSnapshot().revision
}

export function useBroadcastModeSettings(): BroadcastModeSettings {
  const settings = useAppStoreKey('settings')
  return useMemo(
    () => normalizeBroadcastModeSettings(settings?.broadcastMode),
    [settings?.broadcastMode]
  )
}

export function useBroadcastMatcher(): BroadcastMatcher {
  return useBroadcastSnapshot().matcher
}

export function useBroadcastMatchSpans(text: string): RedactionSpan[] {
  const snapshot = useBroadcastSnapshot()
  return useMemo(() => findBroadcastSpansForSnapshot(snapshot, text), [snapshot, text])
}

export function useBroadcastTextRedactor(): (text: string) => string {
  const snapshot = useBroadcastSnapshot()
  return useCallback((text: string) => redactBroadcastTextForSnapshot(snapshot, text), [snapshot])
}

export function useBroadcastSettingsActions(): {
  updateBroadcastMode: (patch: Partial<BroadcastModeSettings>) => Promise<void>
  toggleBroadcastMode: () => Promise<void>
} {
  const settings = useBroadcastModeSettings()

  const updateBroadcastMode = useCallback(
    async (patch: Partial<BroadcastModeSettings>) => {
      const next = normalizeBroadcastModeSettings({
        ...settings,
        ...patch
      })
      await appStoreActions.updateSettings({ broadcastMode: next })
    },
    [settings]
  )

  const toggleBroadcastMode = useCallback(async () => {
    await updateBroadcastMode({ enabled: !settings.enabled })
  }, [settings.enabled, updateBroadcastMode])

  return { updateBroadcastMode, toggleBroadcastMode }
}
