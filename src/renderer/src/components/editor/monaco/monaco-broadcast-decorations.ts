import type { editor } from 'monaco-editor'
import {
  findBroadcastSpansSync,
  getCurrentBroadcastMatcher,
  getCurrentBroadcastSettings,
  redactBroadcastTextSync,
  subscribeBroadcastMatcher
} from '@/components/broadcast-mode/broadcast-mode-runtime'

const FULL_MODEL_SCAN_LINE_LIMIT = 500
const VISIBLE_RANGE_MARGIN_LINES = 40

function collectTargetLineRanges(
  editorInstance: editor.ICodeEditor,
  lineCount: number
): [number, number][] {
  if (lineCount <= FULL_MODEL_SCAN_LINE_LIMIT) {
    return [[1, lineCount]]
  }
  const visible = editorInstance.getVisibleRanges()
  if (visible.length === 0) {
    return [[1, Math.min(lineCount, 120)]]
  }
  const merged: [number, number][] = []
  for (const range of visible) {
    const start = Math.max(1, range.startLineNumber - VISIBLE_RANGE_MARGIN_LINES)
    const end = Math.min(lineCount, range.endLineNumber + VISIBLE_RANGE_MARGIN_LINES)
    const prev = merged.at(-1)
    if (prev && start <= prev[1] + 1) {
      prev[1] = Math.max(prev[1], end)
    } else {
      merged.push([start, end])
    }
  }
  return merged
}

export function installMonacoBroadcastMask(editorInstance: editor.ICodeEditor): () => void {
  const collection = editorInstance.createDecorationsCollection([])
  let disposed = false
  let scrollFrame: number | null = null

  const refreshDecorations = (): void => {
    if (disposed) {
      return
    }
    const matcher = getCurrentBroadcastMatcher()
    const model = editorInstance.getModel()
    if (!matcher.settings.enabled || !model) {
      collection.clear()
      return
    }
    const lineCount = model.getLineCount()
    if (lineCount <= 0) {
      collection.clear()
      return
    }

    const lineRanges = collectTargetLineRanges(editorInstance, lineCount)
    const nextDecorations: editor.IModelDeltaDecoration[] = []

    for (const [startLine, endLine] of lineRanges) {
      for (let lineNumber = startLine; lineNumber <= endLine; lineNumber += 1) {
        const lineText = model.getLineContent(lineNumber)
        if (!lineText) {
          continue
        }
        const spans = findBroadcastSpansSync(lineText)
        for (const span of spans) {
          nextDecorations.push({
            range: {
              startLineNumber: lineNumber,
              startColumn: span.start + 1,
              endLineNumber: lineNumber,
              endColumn: span.end + 1
            },
            options: {
              inlineClassName: 'orca-monaco-broadcast-mask'
            }
          })
        }
      }
    }

    collection.set(nextDecorations)
  }

  refreshDecorations()

  const contentSub = editorInstance.onDidChangeModelContent(() => {
    refreshDecorations()
  })
  const modelSub = editorInstance.onDidChangeModel(() => {
    refreshDecorations()
  })
  const scrollSub = editorInstance.onDidScrollChange((event) => {
    if (!event.scrollTopChanged) {
      return
    }
    const model = editorInstance.getModel()
    if (!model || model.getLineCount() <= FULL_MODEL_SCAN_LINE_LIMIT) {
      return
    }
    if (scrollFrame !== null) {
      return
    }
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = null
      refreshDecorations()
    })
  })
  const unsubscribeMatcher = subscribeBroadcastMatcher(() => {
    refreshDecorations()
  })

  const domNode = editorInstance.getDomNode()
  const onCopy = (event: ClipboardEvent): void => {
    const settings = getCurrentBroadcastSettings()
    if (!settings.enabled || !settings.copyRedacted || event.defaultPrevented) {
      return
    }
    const model = editorInstance.getModel()
    const selections = editorInstance.getSelections()
    if (!model || !selections || selections.length === 0 || !event.clipboardData) {
      return
    }
    const rawParts = selections
      .filter((selection) => !selection.isEmpty())
      .map((selection) => model.getValueInRange(selection))
    if (rawParts.length === 0) {
      return
    }
    const combined = rawParts.join('\n')
    const redacted = redactBroadcastTextSync(combined)
    if (redacted === combined) {
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
    event.clipboardData.setData('text/plain', redacted)
  }
  domNode?.addEventListener('copy', onCopy, { capture: true })

  return () => {
    disposed = true
    if (scrollFrame !== null) {
      window.cancelAnimationFrame(scrollFrame)
      scrollFrame = null
    }
    contentSub.dispose()
    modelSub.dispose()
    scrollSub.dispose()
    unsubscribeMatcher()
    domNode?.removeEventListener('copy', onCopy, { capture: true })
    collection.clear()
  }
}
