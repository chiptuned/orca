import type {
  BroadcastSafeRuntimeContext,
  RedactionSpan
} from '../../../shared/broadcast-mode/broadcast-mode-types'

export type BroadcastModeApi = {
  getRuntimeContext: () => Promise<BroadcastSafeRuntimeContext>
  findKnownSecretMatches: (texts: string[]) => Promise<RedactionSpan[][]>
  onRuntimeContextChanged: (callback: () => void) => () => void
}
