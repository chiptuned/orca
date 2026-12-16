import type { PersistedUIState } from '../../../shared/orca-profiles/persisted-ui-state-types'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import {
  getNextDefaultOnAppearanceSettingValue,
  rebuildAppMenu,
  type AppearanceMenuKey,
  type AppearanceMenuState
} from '../../menu/register-app-menu'
import type { Store } from '../../persistence/loading-store/store'
import { sendToFocusedFullWindow } from '../../window/app-window-routing'
import { isFocusedWindowStatusBarVisible } from '../../window/window-list/window-status-bar-visibility'

export function createMainProcessAppearanceMenuHandlers(options: {
  store: Store | null
  settingsSource: { getSettings: () => GlobalSettings; getUI: () => Readonly<PersistedUIState> }
}): {
  onToggleAppearance: (key: AppearanceMenuKey) => void
  getAppearanceState: () => AppearanceMenuState
} {
  const { store, settingsSource } = options
  return {
    onToggleAppearance: (key) => {
      if (key === 'statusBarVisible') {
        // Renderer owns this persisted UI-state toggle; forward it rather than write settings.
        sendToFocusedFullWindow('ui:toggleStatusBar')
        return
      }
      if (!store) {
        return
      }
      const current = store.getSettings()
      // Missing default-on values must toggle from visible to hidden; the Mobile item is default-off.
      const next =
        key === 'showMobileButton'
          ? current.showMobileButton !== true
          : getNextDefaultOnAppearanceSettingValue(current[key])
      store.updateSettings({ [key]: next }, { notifyListeners: true })
      rebuildAppMenu()
    },
    getAppearanceState: () => {
      const settings = settingsSource.getSettings()
      const ui = settingsSource.getUI()
      return {
        showTasksButton: settings.showTasksButton !== false,
        showAutomationsButton: settings.showAutomationsButton !== false,
        showMobileButton: settings.showMobileButton === true,
        showTitlebarAppName: settings.showTitlebarAppName !== false,
        statusBarVisible: isFocusedWindowStatusBarVisible(ui.statusBarVisible !== false)
      }
    }
  }
}
