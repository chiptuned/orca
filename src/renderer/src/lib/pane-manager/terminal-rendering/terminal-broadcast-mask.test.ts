import { describe, expect, it } from 'vitest'
import { DEFAULT_BROADCAST_MODE_SETTINGS } from '../../../../../shared/broadcast-mode/broadcast-mode-types'
import { compileBroadcastMatcher } from '../../../../../shared/broadcast-mode/broadcast-redactor'
import {
  scanTerminalViewportForMasks,
  type TerminalBufferCellLike,
  type TerminalBufferLike,
  type TerminalBufferLineLike
} from './terminal-broadcast-mask'

function makeLine(text: string, cols: number, isWrapped = false): TerminalBufferLineLike {
  const cells: { chars: string; width: number }[] = []
  let col = 0
  for (const ch of text) {
    if (col >= cols) {
      break
    }
    const isWide = ch.codePointAt(0) !== undefined && ch.codePointAt(0)! > 0x2e80
    const width = isWide && col + 1 < cols ? 2 : 1
    cells[col] = { chars: ch, width }
    if (width === 2) {
      cells[col + 1] = { chars: '', width: 0 }
    }
    col += width
  }
  while (cells.length < cols) {
    cells.push({ chars: '', width: 1 })
  }
  return {
    isWrapped,
    length: cols,
    getCell(x: number): TerminalBufferCellLike | undefined {
      const entry = cells[x]
      if (!entry) {
        return undefined
      }
      return {
        getChars: () => entry.chars,
        getWidth: () => entry.width
      }
    }
  }
}

function makeBuffer(lines: TerminalBufferLineLike[]): TerminalBufferLike {
  return {
    length: lines.length,
    getLine: (y: number) => lines[y]
  }
}

describe('scanTerminalViewportForMasks', () => {
  const matcher = compileBroadcastMatcher({
    ...DEFAULT_BROADCAST_MODE_SETTINGS,
    enabled: true
  })

  it('locates exact column spans on a single physical terminal line', () => {
    const lineText = 'TOKEN=sk-ant-api03-FakeSecretValue123456'
    const cols = 60
    const buffer = makeBuffer([makeLine(lineText, cols)])

    const rects = scanTerminalViewportForMasks(buffer, 0, 5, cols, matcher.findMatches)
    expect(rects).toEqual([
      {
        row: 0,
        colStart: 6,
        colEnd: lineText.length,
        category: 'secrets'
      }
    ])
  })

  it('handles secrets soft-wrapped across physical terminal rows and viewport edges', () => {
    const cols = 24
    // Row 0 ends with prefix "Bearer sk-ant-api" (cols 7..23 -> len 17), Row 1 wraps rest "03-FakeSecret998877"
    const row0 = makeLine('Header sk-ant-api03-Fake', cols, false)
    const row1 = makeLine('SecretValue998877 ok', cols, true)
    const buffer = makeBuffer([row0, row1])

    const allVisible = scanTerminalViewportForMasks(buffer, 0, 2, cols, matcher.findMatches)
    expect(allVisible).toEqual([
      { row: 0, colStart: 7, colEnd: 24, category: 'secrets' },
      { row: 1, colStart: 0, colEnd: 17, category: 'secrets' }
    ])

    // When scrolled down to viewportY=1, still detects the wrapped tail crossing top edge.
    const scrolled = scanTerminalViewportForMasks(buffer, 1, 2, cols, matcher.findMatches)
    expect(scrolled).toEqual([{ row: 0, colStart: 0, colEnd: 17, category: 'secrets' }])
  })

  it('maps columns accurately past double-width CJK glyphs', () => {
    const cols = 40
    // Two wide chars occupy cols 0..3; space at 4; email starts at col 5
    const line = makeLine('你好 alice@internal-corp.io', cols)
    const buffer = makeBuffer([line])

    const rects = scanTerminalViewportForMasks(buffer, 0, 2, cols, matcher.findMatches)
    expect(rects).toEqual([
      {
        row: 0,
        colStart: 5,
        colEnd: 5 + 'alice@internal-corp.io'.length,
        category: 'emails'
      }
    ])
  })

  it('returns empty when disabled or no match exists', () => {
    const disabled = compileBroadcastMatcher(DEFAULT_BROADCAST_MODE_SETTINGS)
    const buffer = makeBuffer([makeLine('alice@internal-corp.io', 40)])

    expect(scanTerminalViewportForMasks(buffer, 0, 2, 40, disabled.findMatches)).toEqual([])
    expect(
      scanTerminalViewportForMasks(
        makeBuffer([makeLine('echo hello world', 40)]),
        0,
        2,
        40,
        matcher.findMatches
      )
    ).toEqual([])
  })
})
