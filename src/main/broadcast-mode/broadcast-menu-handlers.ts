import { normalizeBroadcastModeSettings } from '../../shared/broadcast-mode/broadcast-mode-types'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import type { Store } from '../persistence/loading-store/store'
import { notifyBroadcastModeSettingsChanged } from './broadcast-runtime-context'

export function createBroadcastModeMenuHandlers(options: {
  store: Store | null
  settingsSource: { getSettings: () => GlobalSettings }
  rebuildMenu: () => void
}): {
  onToggleBroadcastMode: () => void
  getBroadcastModeEnabled: () => boolean
} {
  const { store, settingsSource, rebuildMenu } = options
  return {
    onToggleBroadcastMode: () => {
      if (!store) {
        return
      }
      const current = normalizeBroadcastModeSettings(store.getSettings().broadcastMode)
      const result = store.updateSettings(
        { broadcastMode: { ...current, enabled: !current.enabled } },
        { notifyListeners: true }
      )
      notifyBroadcastModeSettingsChanged(result)
      rebuildMenu()
    },
    getBroadcastModeEnabled: () => settingsSource.getSettings().broadcastMode?.enabled === true
  }
}
