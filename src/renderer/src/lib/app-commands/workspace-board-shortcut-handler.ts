import { TOGGLE_WORKSPACE_BOARD_EVENT } from '../../components/sidebar/workspace-board/surface/useWorkspaceBoardPanel'
import type { KeybindingActionId } from '../../../../shared/keybindings/types'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { isWorkspaceBoardAvailable } from '../../../../shared/settings/workspace-board-availability'

export function createWorkspaceBoardShortcutHandler(args: {
  activeView: string
  claim: (actionId: KeybindingActionId, run: () => void) => boolean
  getSettings: () => GlobalSettings | null
  openSidebar: () => void
  showWorkspaceList: (after: () => void) => boolean
}): () => boolean {
  const { activeView, claim, getSettings, openSidebar, showWorkspaceList } = args
  return () => {
    // A new profile has no board, so its (user-bound) chord falls through like any unbound key.
    if (activeView === 'settings' || !isWorkspaceBoardAvailable(getSettings())) {
      return false
    }
    return claim('workspace.openBoard', () => {
      const toggleBoard = (): void => {
        window.dispatchEvent(new CustomEvent(TOGGLE_WORKSPACE_BOARD_EVENT))
      }
      if (showWorkspaceList(toggleBoard)) {
        return
      }
      openSidebar()
      toggleBoard()
    })
  }
}
