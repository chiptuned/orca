import { memo, useMemo, type CSSProperties, type ReactNode } from 'react'
import { useHighlightedSyntax } from '@/lib/syntax-highlighting/use-highlighted-syntax'
import type { SyntaxLine } from '@/lib/syntax-highlighting/incremental-syntax-tokenizer'
import { SYNTAX_FONT_STYLE, type SyntaxToken } from '@/lib/syntax-highlighting/syntax-highlighter'
import type { RedactionSpan } from '../../../../../../shared/broadcast-mode/broadcast-mode-types'
import { formatRedactionPlaceholder } from '../../../../../../shared/broadcast-mode/broadcast-redactor'
import {
  useBroadcastMatchSpans,
  useBroadcastModeSettings
} from '@/components/broadcast-mode/broadcast-mode-runtime'

function tokenStyle(token: SyntaxToken): CSSProperties {
  const style: CSSProperties = token.color ? { color: token.color } : {}
  const { fontStyle } = token
  if (fontStyle) {
    if (fontStyle & SYNTAX_FONT_STYLE.italic) {
      style.fontStyle = 'italic'
    }
    if (fontStyle & SYNTAX_FONT_STYLE.bold) {
      style.fontWeight = 'bold'
    }
    const underline = Boolean(fontStyle & SYNTAX_FONT_STYLE.underline)
    const strikethrough = Boolean(fontStyle & SYNTAX_FONT_STYLE.strikethrough)
    if (underline || strikethrough) {
      style.textDecorationLine =
        underline && strikethrough
          ? 'underline line-through'
          : underline
            ? 'underline'
            : 'line-through'
    }
  }
  return style
}

function renderTokenSlice(token: SyntaxToken, slice: string, key: string): ReactNode {
  if (!slice) {
    return null
  }
  if (slice.trim() && (token.color || token.fontStyle)) {
    return (
      <span key={key} style={tokenStyle(token)}>
        {slice}
      </span>
    )
  }
  return slice
}

function renderMaskedLine(line: SyntaxLine, spans: readonly RedactionSpan[]): ReactNode {
  const parts: ReactNode[] = []
  let spanIndex = 0

  for (let tokenIndex = 0; tokenIndex < line.tokens.length; tokenIndex += 1) {
    const token = line.tokens[tokenIndex]
    const tokenDocStart = line.start + token.offset
    const tokenDocEnd = tokenDocStart + token.content.length
    let cursor = tokenDocStart

    while (cursor < tokenDocEnd) {
      while (spanIndex < spans.length && spans[spanIndex].end <= cursor) {
        spanIndex += 1
      }
      const activeSpan = spanIndex < spans.length ? spans[spanIndex] : null
      if (!activeSpan || activeSpan.start >= tokenDocEnd) {
        parts.push(
          renderTokenSlice(
            token,
            token.content.slice(cursor - tokenDocStart),
            `${token.offset}:${cursor}`
          )
        )
        break
      }
      if (activeSpan.start > cursor) {
        parts.push(
          renderTokenSlice(
            token,
            token.content.slice(cursor - tokenDocStart, activeSpan.start - tokenDocStart),
            `${token.offset}:${cursor}`
          )
        )
        cursor = activeSpan.start
        continue
      }
      const clampedStart = Math.max(activeSpan.start, line.start)
      if (cursor === clampedStart) {
        parts.push(
          <span key={`mask-${cursor}`} className="orca-broadcast-pill">
            {formatRedactionPlaceholder(activeSpan, 'bullets')}
          </span>
        )
      }
      const nextCursor = Math.min(tokenDocEnd, activeSpan.end)
      if (nextCursor <= cursor) {
        break
      }
      cursor = nextCursor
    }
  }

  return (
    <>
      {parts}
      {line.ending}
    </>
  )
}

function renderMaskedTail(
  code: string,
  startOffset: number,
  spans: readonly RedactionSpan[]
): ReactNode {
  const tail = code.slice(startOffset)
  if (!tail || spans.length === 0) {
    return tail
  }
  const relevant = spans.filter((span) => span.end > startOffset)
  if (relevant.length === 0) {
    return tail
  }
  const nodes: ReactNode[] = []
  let cursor = startOffset
  for (const span of relevant) {
    if (span.start > cursor) {
      nodes.push(code.slice(cursor, span.start))
    }
    const clampedStart = Math.max(span.start, startOffset)
    nodes.push(
      <span key={`tail-mask-${clampedStart}`} className="orca-broadcast-pill">
        {formatRedactionPlaceholder(span, 'bullets')}
      </span>
    )
    cursor = Math.max(cursor, span.end)
  }
  if (cursor < code.length) {
    nodes.push(code.slice(cursor))
  }
  return nodes
}

const HighlightedLine = memo(function HighlightedLine({ line }: { line: SyntaxLine }) {
  return (
    <>
      {line.tokens.map((token) =>
        token.content.trim() && (token.color || token.fontStyle) ? (
          <span key={token.offset} style={tokenStyle(token)}>
            {token.content}
          </span>
        ) : (
          token.content
        )
      )}
      {line.ending}
    </>
  )
})

/** Colors `code` in place; its text is unchanged, so layout and copy match the plain fallback. */
export const NativeChatHighlightedCode = memo(function NativeChatHighlightedCode({
  code,
  language,
  streaming = false
}: {
  code: string
  language: string
  streaming?: boolean
}): ReactNode {
  const progress = useHighlightedSyntax(code, language, streaming)
  const broadcastSettings = useBroadcastModeSettings()
  const spans = useBroadcastMatchSpans(code)
  const hasMasks = broadcastSettings.enabled && spans.length > 0

  const lineLengthMap = useMemo(() => {
    if (!hasMasks || !progress) {
      return null
    }
    return progress.lines.map((line) => {
      let lineLen = 0
      for (const token of line.tokens) {
        lineLen += token.content.length
      }
      const lineEnd = line.start + lineLen
      return spans.some((span) => span.start < lineEnd && span.end > line.start)
    })
  }, [hasMasks, progress, spans])

  if (!progress) {
    return hasMasks ? renderMaskedTail(code, 0, spans) : code
  }

  return (
    <>
      {progress.lines.map((line, index) =>
        lineLengthMap?.[index] ? (
          renderMaskedLine(line, spans)
        ) : (
          <HighlightedLine key={line.start} line={line} />
        )
      )}
      {hasMasks
        ? renderMaskedTail(code, progress.highlightedLength, spans)
        : code.slice(progress.highlightedLength)}
    </>
  )
})
