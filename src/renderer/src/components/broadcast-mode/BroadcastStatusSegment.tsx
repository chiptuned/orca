import { Radio, Shield, SlidersHorizontal } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useShortcutKeyDetails } from '@/lib/keyboard/useShortcutLabel'
import { appStoreActions } from '@/store/actions'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from '../status-bar/composition/status-bar-context-menu-policy'
import { useBroadcastModeSettings, useBroadcastSettingsActions } from './broadcast-mode-runtime'

export function BroadcastStatusSegment() {
  const t = useTranslate()
  const settings = useBroadcastModeSettings()
  const { updateBroadcastMode, toggleBroadcastMode } = useBroadcastSettingsActions()
  const shortcut = useShortcutKeyDetails('view.toggleBroadcastMode')

  if (!settings.enabled) {
    return null
  }

  const label = t('broadcastMode.status.active', 'Broadcast')

  const openPrivacySettings = (): void => {
    appStoreActions.openSettingsTarget({ pane: 'privacy', repoId: null })
    appStoreActions.openSettingsPage()
  }

  return (
    <DropdownMenu modal={false}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
              data-testid="broadcast-status-pill"
              className="inline-flex h-5 cursor-pointer items-center gap-1 rounded border border-destructive/35 bg-destructive/15 px-1.5 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/20"
              aria-label={t(
                'broadcastMode.status.ariaLabel',
                'Broadcast Mode is active. Click to configure or disable.'
              )}
            >
              <Radio className="size-3 shrink-0" />
              <span>{label}</span>
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          <span className="flex items-center gap-2">
            <span>{t('broadcastMode.status.tooltip', 'Broadcast Mode active')}</span>
            {shortcut.keys.length > 0 ? (
              <ShortcutKeyCombo
                keys={shortcut.keys}
                doubleTap={shortcut.doubleTap}
                size="compact"
              />
            ) : null}
          </span>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
        side="top"
        align="end"
        sideOffset={8}
        className="w-64"
      >
        <DropdownMenuLabel>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-foreground">
              <Radio className="size-3.5 text-destructive" />
              {t('broadcastMode.title', 'Broadcast Mode')}
            </span>
            {shortcut.keys.length > 0 ? (
              <ShortcutKeyCombo
                keys={shortcut.keys}
                doubleTap={shortcut.doubleTap}
                size="compact"
              />
            ) : null}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={settings.shieldBrowserPanes}
          onCheckedChange={(checked) => void updateBroadcastMode({ shieldBrowserPanes: checked })}
        >
          <Shield className="mr-1.5 size-3.5" />
          {t('broadcastMode.shieldBrowser', 'Shield browser & emulator panes')}
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={settings.shieldSensitiveFiles}
          onCheckedChange={(checked) => void updateBroadcastMode({ shieldSensitiveFiles: checked })}
        >
          {t('broadcastMode.shieldSensitiveFiles', 'Shield .env and key files')}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={openPrivacySettings}>
          <SlidersHorizontal className="mr-1.5 size-3.5" />
          {t('broadcastMode.openSettings', 'Privacy & Broadcast settings…')}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            void toggleBroadcastMode()
          }}
        >
          {t('broadcastMode.turnOff', 'Turn off Broadcast Mode')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
