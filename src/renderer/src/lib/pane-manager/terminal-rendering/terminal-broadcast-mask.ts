import type {
  BroadcastRedactionCategory,
  RedactionSpan
} from '../../../../../shared/broadcast-mode/broadcast-mode-types'

const MAX_WRAP_LOOKAROUND_ROWS = 64

export type TerminalMaskRect = {
  row: number
  colStart: number
  colEnd: number
  category: BroadcastRedactionCategory
}

export type TerminalBufferCellLike = {
  getChars(): string
  getWidth(): number
}

export type TerminalBufferLineLike = {
  isWrapped: boolean
  length: number
  getCell(x: number, cell?: TerminalBufferCellLike): TerminalBufferCellLike | undefined
}

export type TerminalBufferLike = {
  length: number
  getLine(y: number): TerminalBufferLineLike | undefined
}

type LogicalRowChunk = {
  absRow: number
  text: string
  colStarts: number[]
  colEnds: number[]
}

function extractPhysicalRowChunk(
  line: TerminalBufferLineLike,
  absRow: number,
  cols: number,
  trimTrailingEmpty: boolean
): LogicalRowChunk {
  const limit = Math.min(cols, line.length)
  const chars: string[] = []
  const colStarts: number[] = []
  const colEnds: number[] = []

  let lastNonEmptyCharIndex = -1
  let col = 0
  while (col < limit) {
    const cell = line.getCell(col)
    if (!cell) {
      col += 1
      continue
    }
    const width = cell.getWidth()
    if (width === 0) {
      // Trailing spacer cell of a preceding wide glyph.
      col += 1
      continue
    }
    const rawChars = cell.getChars()
    const cellEnd = Math.min(cols, col + Math.max(1, width))
    if (rawChars === '') {
      chars.push(' ')
      colStarts.push(col)
      colEnds.push(cellEnd)
    } else {
      for (let i = 0; i < rawChars.length; i += 1) {
        chars.push(rawChars[i])
        colStarts.push(col)
        colEnds.push(cellEnd)
      }
      lastNonEmptyCharIndex = chars.length - 1
    }
    col += Math.max(1, width)
  }

  const effectiveLength = trimTrailingEmpty ? lastNonEmptyCharIndex + 1 : chars.length
  return {
    absRow,
    text: chars.slice(0, effectiveLength).join(''),
    colStarts: colStarts.slice(0, effectiveLength),
    colEnds: colEnds.slice(0, effectiveLength)
  }
}

export function scanTerminalViewportForMasks(
  buffer: TerminalBufferLike,
  viewportY: number,
  rows: number,
  cols: number,
  findSpans: (text: string) => readonly RedactionSpan[]
): TerminalMaskRect[] {
  if (rows <= 0 || cols <= 0 || buffer.length <= 0) {
    return []
  }

  const clampedStart = Math.max(0, Math.min(viewportY, buffer.length - 1))
  const clampedEnd = Math.max(clampedStart, Math.min(buffer.length - 1, viewportY + rows - 1))

  let scanStart = clampedStart
  let backSteps = 0
  while (
    scanStart > 0 &&
    backSteps < MAX_WRAP_LOOKAROUND_ROWS &&
    buffer.getLine(scanStart)?.isWrapped === true
  ) {
    scanStart -= 1
    backSteps += 1
  }

  let scanEnd = clampedEnd
  let forwardSteps = 0
  while (
    scanEnd + 1 < buffer.length &&
    forwardSteps < MAX_WRAP_LOOKAROUND_ROWS &&
    buffer.getLine(scanEnd + 1)?.isWrapped === true
  ) {
    scanEnd += 1
    forwardSteps += 1
  }

  const rects: TerminalMaskRect[] = []
  let rowIndex = scanStart

  while (rowIndex <= scanEnd) {
    const groupRows: { absRow: number; line: TerminalBufferLineLike }[] = []
    while (rowIndex <= scanEnd) {
      const line = buffer.getLine(rowIndex)
      if (!line) {
        rowIndex += 1
        break
      }
      if (groupRows.length > 0 && !line.isWrapped) {
        break
      }
      groupRows.push({ absRow: rowIndex, line })
      rowIndex += 1
    }

    if (groupRows.length === 0) {
      continue
    }

    const chunks: LogicalRowChunk[] = []
    let logicalText = ''
    const charAbsRows: number[] = []
    const charColStarts: number[] = []
    const charColEnds: number[] = []

    for (let i = 0; i < groupRows.length; i += 1) {
      const { absRow, line } = groupRows[i]
      const isLastRowInGroup = i === groupRows.length - 1
      const chunk = extractPhysicalRowChunk(line, absRow, cols, isLastRowInGroup)
      chunks.push(chunk)
      logicalText += chunk.text
      for (let c = 0; c < chunk.colStarts.length; c += 1) {
        charAbsRows.push(chunk.absRow)
        charColStarts.push(chunk.colStarts[c])
        charColEnds.push(chunk.colEnds[c])
      }
    }

    if (!logicalText) {
      continue
    }

    const spans = findSpans(logicalText)
    if (spans.length === 0) {
      continue
    }

    for (const span of spans) {
      const startIdx = Math.max(0, span.start)
      const endIdx = Math.min(logicalText.length, span.end)
      let currentRow = -1
      let rectColStart = 0
      let rectColEnd = 0

      for (let idx = startIdx; idx < endIdx; idx += 1) {
        const absRow = charAbsRows[idx]
        if (absRow < viewportY || absRow >= viewportY + rows) {
          continue
        }
        const viewportRow = absRow - viewportY
        const cellStart = charColStarts[idx]
        const cellEnd = charColEnds[idx]
        if (viewportRow !== currentRow) {
          if (currentRow !== -1) {
            rects.push({
              row: currentRow,
              colStart: rectColStart,
              colEnd: rectColEnd,
              category: span.category
            })
          }
          currentRow = viewportRow
          rectColStart = cellStart
          rectColEnd = cellEnd
        } else {
          if (cellStart < rectColStart) {
            rectColStart = cellStart
          }
          if (cellEnd > rectColEnd) {
            rectColEnd = cellEnd
          }
        }
      }

      if (currentRow !== -1) {
        rects.push({
          row: currentRow,
          colStart: rectColStart,
          colEnd: rectColEnd,
          category: span.category
        })
      }
    }
  }

  return rects
}
