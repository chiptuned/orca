import { showWorkspaceListThen } from '../../components/app-rail/app-rail-navigation'
import { TOGGLE_WORKSPACE_BOARD_EVENT } from '../../components/sidebar/workspace-board/surface/useWorkspaceBoardPanel'
import type { KeybindingActionId } from '../../../../shared/keybindings/types'
import { isWorkspaceBoardAvailable } from '../../../../shared/settings/workspace-board-availability'
import { useAppStore } from '../../store/index'

type AppStoreState = ReturnType<typeof useAppStore.getState>

export function createWorkspaceBoardShortcutHandler(args: {
  activeView: AppStoreState['activeView']
  claim: (actionId: KeybindingActionId, run: () => void) => boolean
}): () => boolean {
  const { activeView, claim } = args
  return () => {
    // A new profile has no board, so its (user-bound) chord falls through like any unbound key.
    if (activeView === 'settings' || !isWorkspaceBoardAvailable(useAppStore.getState().settings)) {
      return false
    }
    return claim('workspace.openBoard', () => {
      const toggleBoard = (): void => {
        window.dispatchEvent(new CustomEvent(TOGGLE_WORKSPACE_BOARD_EVENT))
      }
      if (showWorkspaceListThen(useAppStore, toggleBoard)) {
        return
      }
      useAppStore.getState().setSidebarOpen(true)
      toggleBoard()
    })
  }
}
