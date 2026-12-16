import type { KeybindingActionId } from '../../shared/keybindings/types'
import { translateMain } from '../i18n/main-i18n'

export type AppearanceMenuState = {
  showTasksButton: boolean
  showAutomationsButton: boolean
  showMobileButton: boolean
  showTitlebarAppName: boolean
  statusBarVisible: boolean
}

export type AppearanceMenuKey = keyof AppearanceMenuState

export function getNextDefaultOnAppearanceSettingValue(current: boolean | undefined): boolean {
  return !(current !== false)
}

export function createAppMenuAppearanceSubmenu(options: {
  appearance: AppearanceMenuState
  shortcutHint: (label: string, actionId: KeybindingActionId) => Electron.MenuItemConstructorOptions
  onToggleLeftSidebar: () => void
  onToggleRightSidebar: () => void
  onToggleAppearance: (key: AppearanceMenuKey) => void
}): Electron.MenuItemConstructorOptions {
  const {
    appearance,
    shortcutHint,
    onToggleLeftSidebar,
    onToggleRightSidebar,
    onToggleAppearance
  } = options
  // Electron menus are not reactive; rebuild after appearance settings change.
  return {
    label: translateMain('menu.appearance', 'Appearance'),
    submenu: [
      {
        // Display hints only: native accelerators bypass markdown bold handling and renderer-owned sidebar state.
        ...shortcutHint(
          translateMain('menu.toggleLeftSidebar', 'Toggle Left Sidebar'),
          'sidebar.left.toggle'
        ),
        click: () => onToggleLeftSidebar()
      },
      {
        ...shortcutHint(
          translateMain('menu.toggleRightSidebar', 'Toggle Right Sidebar'),
          'sidebar.right.toggle'
        ),
        click: () => onToggleRightSidebar()
      },
      {
        label: translateMain('menu.showStatusBar', 'Show Status Bar'),
        type: 'checkbox',
        checked: appearance.statusBarVisible,
        click: () => onToggleAppearance('statusBarVisible')
      },
      { type: 'separator' },
      {
        label: translateMain('menu.showTasksButton', 'Show Tasks Button'),
        type: 'checkbox',
        checked: appearance.showTasksButton,
        click: () => onToggleAppearance('showTasksButton')
      },
      {
        label: translateMain('menu.showAutomationsButton', 'Show Automations Button'),
        type: 'checkbox',
        checked: appearance.showAutomationsButton,
        click: () => onToggleAppearance('showAutomationsButton')
      },
      {
        label: translateMain('menu.showMobileButton', 'Show Orca Mobile Button'),
        type: 'checkbox',
        checked: appearance.showMobileButton,
        click: () => onToggleAppearance('showMobileButton')
      },
      {
        label: translateMain('menu.showTitlebarAppName', 'Show Titlebar App Name'),
        type: 'checkbox',
        checked: appearance.showTitlebarAppName,
        click: () => onToggleAppearance('showTitlebarAppName')
      }
    ]
  }
}
