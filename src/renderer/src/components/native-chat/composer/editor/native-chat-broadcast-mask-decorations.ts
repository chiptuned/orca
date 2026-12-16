import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import {
  findBroadcastSpansSync,
  getCurrentBroadcastMatcher,
  getCurrentBroadcastSettings,
  redactBroadcastTextSync,
  subscribeBroadcastMatcher
} from '@/components/broadcast-mode/broadcast-mode-runtime'

const BROADCAST_MASK_PLUGIN_KEY = new PluginKey<DecorationSet>('nativeChatBroadcastMask')

function buildBroadcastMaskDecorations(doc: ProseMirrorNode): DecorationSet {
  const matcher = getCurrentBroadcastMatcher()
  if (!matcher.settings.enabled) {
    return DecorationSet.empty
  }
  const decorations: Decoration[] = []
  doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      for (const span of findBroadcastSpansSync(node.text)) {
        decorations.push(
          Decoration.inline(
            pos + span.start,
            pos + span.end,
            { class: 'orca-broadcast-composer-pill' },
            {}
          )
        )
      }
    }
    return !node.isInline
  })
  return decorations.length > 0 ? DecorationSet.create(doc, decorations) : DecorationSet.empty
}

export const NativeChatBroadcastMask = Extension.create({
  name: 'nativeChatBroadcastMask',
  addProseMirrorPlugins() {
    const key = BROADCAST_MASK_PLUGIN_KEY
    return [
      new Plugin({
        key,
        state: {
          init: (_config, state) => buildBroadcastMaskDecorations(state.doc),
          apply: (tr, previous) => {
            const refreshRequested = tr.getMeta(key) === true
            if (!tr.docChanged && !refreshRequested) {
              return previous
            }
            if (tr.getMeta('composition') !== undefined) {
              return previous.map(tr.mapping, tr.doc)
            }
            return buildBroadcastMaskDecorations(tr.doc)
          }
        },
        view: (editorView) => {
          const unsubscribe = subscribeBroadcastMatcher(() => {
            queueMicrotask(() => {
              if (!editorView.isDestroyed) {
                editorView.dispatch(editorView.state.tr.setMeta(key, true))
              }
            })
          })
          return {
            destroy: () => {
              unsubscribe()
            }
          }
        },
        props: {
          decorations: (state) => key.getState(state),
          handleDOMEvents: {
            compositionend: (view) => {
              view.dispatch(view.state.tr.setMeta(key, true))
              return false
            },
            copy: (view, event) => {
              const settings = getCurrentBroadcastSettings()
              if (!settings.enabled || !settings.copyRedacted || event.defaultPrevented) {
                return false
              }
              const { from, to } = view.state.selection
              if (from >= to || !event.clipboardData) {
                return false
              }
              const rawSelected = view.state.doc.textBetween(from, to, '\n', '\n')
              const redacted = redactBroadcastTextSync(rawSelected)
              if (redacted === rawSelected) {
                return false
              }
              event.preventDefault()
              event.clipboardData.setData('text/plain', redacted)
              return true
            }
          }
        }
      })
    ]
  }
})
