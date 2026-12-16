import type { Terminal } from '@xterm/xterm'
import { useAppStore } from '@/store/index'
import { stripTerminalSelectionGutter } from '../../../../../shared/terminal/output/terminal-selection-gutter'
import {
  getCurrentBroadcastSettings,
  redactBroadcastTextSync
} from '@/components/broadcast-mode/broadcast-mode-runtime'

/**
 * The selection text every terminal clipboard path should write: screen cells
 * minus the left gutter the agent CLI painted them behind (#19770).
 */
export function readTerminalClipboardSelection(terminal: Pick<Terminal, 'getSelection'>): string {
  const selection = terminal.getSelection()
  // Missing legacy settings retain the default trimming behavior.
  const trimmed =
    useAppStore.getState().settings?.terminalCopyTrimsGutter === false
      ? selection
      : stripTerminalSelectionGutter(selection)
  const settings = getCurrentBroadcastSettings()
  return settings.enabled && settings.copyRedacted ? redactBroadcastTextSync(trimmed) : trimmed
}
