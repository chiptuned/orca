import os from 'node:os'
import { BrowserWindow } from 'electron'
import {
  DEFAULT_BROADCAST_MODE_SETTINGS,
  normalizeBroadcastModeSettings,
  type BroadcastMatcher,
  type BroadcastModeSettings,
  type BroadcastRedactionStyle,
  type BroadcastSafeRuntimeContext,
  type RedactionSpan
} from '../../shared/broadcast-mode/broadcast-mode-types'
import { compileBroadcastMatcher } from '../../shared/broadcast-mode/broadcast-redactor'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { getHostProjectSecretBindingStore } from '../credentials/project-secrets/host-project-secret-binding-store'
import type { Store } from '../persistence/loading-store/store'
import { listRegisteredSshTargets } from '../ssh/targets/ssh-target-registry'
import { knownSecretIndex } from './known-secret-index'

let boundStore: Store | null = null
let mainMatcher: BroadcastMatcher = compileBroadcastMatcher(DEFAULT_BROADCAST_MODE_SETTINGS)
let unbindProjectSecretListener: (() => void) | null = null
const settingsChangedListeners = new Set<() => void>()

function readSshHostTokens(): string[] {
  const tokens = new Set<string>()
  for (const target of listRegisteredSshTargets()) {
    if (target.host) {
      tokens.add(target.host)
    }
    if (target.configHost) {
      tokens.add(target.configHost)
    }
    if (target.label) {
      tokens.add(target.label)
    }
  }
  return [...tokens]
}

function readSafeHostIdentifiers(): {
  localUsername: string
  localHostname: string
  sshHosts: string[]
} {
  let localUsername = ''
  try {
    localUsername = os.userInfo().username
  } catch {
    localUsername = ''
  }
  let localHostname = ''
  try {
    localHostname = os.hostname()
  } catch {
    localHostname = ''
  }
  return {
    localUsername,
    localHostname,
    sshHosts: readSshHostTokens()
  }
}

function rebuildMainMatcher(settings?: GlobalSettings): void {
  const current = settings ?? boundStore?.getSettings()
  const broadcast = normalizeBroadcastModeSettings(current?.broadcastMode)
  if (!broadcast.enabled) {
    mainMatcher = compileBroadcastMatcher(broadcast)
    return
  }
  const hostIds = readSafeHostIdentifiers()
  mainMatcher = compileBroadcastMatcher(broadcast, {
    ...hostIds,
    knownSecrets: broadcast.matchKnownSecrets ? knownSecretIndex.getValuesForMainMatcher() : []
  })
}

export function broadcastRuntimeContextChanged(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send('broadcastMode:runtimeContextChanged')
    }
  }
}

export function initBroadcastModeMain(store: Store): void {
  boundStore = store
  unbindProjectSecretListener?.()
  unbindProjectSecretListener = getHostProjectSecretBindingStore().onBindingsChanged(() => {
    invalidateBroadcastKnownSecrets()
  })
  const initial = store.getSettings()
  void syncBroadcastModeWithSettings(initial)
}

export async function syncBroadcastModeWithSettings(settings: GlobalSettings): Promise<void> {
  const broadcast = normalizeBroadcastModeSettings(settings.broadcastMode)
  const shouldLoadSecrets =
    broadcast.enabled && broadcast.matchKnownSecrets && broadcast.categories.secrets
  await knownSecretIndex.configure(shouldLoadSecrets)
  rebuildMainMatcher(settings)
  broadcastRuntimeContextChanged()
  for (const listener of settingsChangedListeners) {
    listener()
  }
}

export function notifyBroadcastModeSettingsChanged(settings: GlobalSettings): void {
  void syncBroadcastModeWithSettings(settings)
}

export function invalidateBroadcastKnownSecrets(): void {
  void (async () => {
    await knownSecretIndex.invalidate()
    rebuildMainMatcher()
    broadcastRuntimeContextChanged()
    for (const listener of settingsChangedListeners) {
      listener()
    }
  })()
}

export function onMainBroadcastModeChanged(listener: () => void): () => void {
  settingsChangedListeners.add(listener)
  return () => {
    settingsChangedListeners.delete(listener)
  }
}

export async function getSafeBroadcastRuntimeContext(
  store: Store
): Promise<BroadcastSafeRuntimeContext> {
  const broadcast = normalizeBroadcastModeSettings(store.getSettings().broadcastMode)
  const hostIds = readSafeHostIdentifiers()
  if (!broadcast.enabled) {
    return { ...hostIds, hasKnownSecrets: false }
  }
  const shouldLoadSecrets = broadcast.matchKnownSecrets && broadcast.categories.secrets
  if (shouldLoadSecrets) {
    await knownSecretIndex.configure(true)
    rebuildMainMatcher(store.getSettings())
  }
  return {
    ...hostIds,
    hasKnownSecrets: shouldLoadSecrets && knownSecretIndex.hasSecrets()
  }
}

export async function findKnownSecretMatchesInMain(
  texts: readonly string[],
  store: Store
): Promise<RedactionSpan[][]> {
  const broadcast: BroadcastModeSettings = normalizeBroadcastModeSettings(
    store.getSettings().broadcastMode
  )
  if (!broadcast.enabled || !broadcast.matchKnownSecrets || !broadcast.categories.secrets) {
    return texts.map(() => [])
  }
  await knownSecretIndex.ensureLoaded()
  return knownSecretIndex.findSpans(texts)
}

export function isMainBroadcastModeEnabled(): boolean {
  return mainMatcher.settings.enabled
}

export function redactMainProcessText(
  text: string,
  style: BroadcastRedactionStyle = 'bullets'
): string {
  if (!mainMatcher.settings.enabled || !text) {
    return text
  }
  return mainMatcher.redactText(text, style)
}
