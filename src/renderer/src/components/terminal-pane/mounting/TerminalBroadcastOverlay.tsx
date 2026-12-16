import { memo, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import {
  scanTerminalViewportForMasks,
  type TerminalBufferLike
} from '@/lib/pane-manager/terminal-rendering/terminal-broadcast-mask'
import {
  findBroadcastSpansSync,
  subscribeBroadcastMatcher,
  useBroadcastModeSettings
} from '@/components/broadcast-mode/broadcast-mode-runtime'

type CoreRenderMetrics = {
  _core?: {
    _renderService?: {
      dimensions?: {
        css?: {
          cell?: {
            width?: number
            height?: number
          }
        }
      }
    }
  }
}

function readPillPalette(): { bg: string; border: string; dot: string } {
  const styles = getComputedStyle(document.documentElement)
  return {
    bg: styles.getPropertyValue('--broadcast-pill-bg').trim() || '#0f1117',
    border: styles.getPropertyValue('--broadcast-pill-border').trim() || 'rgba(255,255,255,0.16)',
    dot: styles.getPropertyValue('--broadcast-pill-dot').trim() || 'rgba(203,213,225,0.75)'
  }
}

function drawRoundedMaskPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  palette: { bg: string; border: string; dot: string }
): void {
  const radius = Math.min(4, height / 3, width / 3)
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, radius)
  } else {
    ctx.rect(x, y, width, height)
  }
  ctx.fillStyle = palette.bg
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = palette.border
  ctx.stroke()

  ctx.fillStyle = palette.dot
  const cy = y + height / 2
  const spacing = 6
  for (let dotX = x + 5; dotX < x + width - 4; dotX += spacing) {
    ctx.beginPath()
    ctx.arc(dotX, cy, 1.3, 0, Math.PI * 2)
    ctx.fill()
  }
}

const PaneTerminalBroadcastCanvas = memo(function PaneTerminalBroadcastCanvas({
  pane
}: {
  pane: ManagedPane
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    const terminal = pane.terminal
    let disposed = false

    const paint = (): void => {
      if (disposed || !canvas.isConnected) {
        return
      }
      const screenEl = pane.container.querySelector('.xterm-screen')
      if (!(screenEl instanceof HTMLElement)) {
        canvas.style.display = 'none'
        return
      }

      const containerRect = pane.container.getBoundingClientRect()
      const screenRect = screenEl.getBoundingClientRect()
      if (screenRect.width <= 0 || screenRect.height <= 0) {
        canvas.style.display = 'none'
        return
      }

      canvas.style.display = 'block'
      canvas.style.left = `${screenRect.left - containerRect.left}px`
      canvas.style.top = `${screenRect.top - containerRect.top}px`
      canvas.style.width = `${screenRect.width}px`
      canvas.style.height = `${screenRect.height}px`

      const dpr = Math.max(1, window.devicePixelRatio || 1)
      const targetWidth = Math.max(1, Math.round(screenRect.width * dpr))
      const targetHeight = Math.max(1, Math.round(screenRect.height * dpr))
      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth
        canvas.height = targetHeight
      }

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        return
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, screenRect.width, screenRect.height)

      const buffer = terminal.buffer?.active
      if (!buffer || terminal.cols <= 0 || terminal.rows <= 0) {
        return
      }

      const rects = scanTerminalViewportForMasks(
        buffer as unknown as TerminalBufferLike,
        buffer.viewportY,
        terminal.rows,
        terminal.cols,
        findBroadcastSpansSync
      )
      if (rects.length === 0) {
        return
      }

      const coreCell = (terminal as unknown as CoreRenderMetrics)._core?._renderService?.dimensions
        ?.css?.cell
      const cellWidth =
        coreCell?.width && coreCell.width > 0 ? coreCell.width : screenRect.width / terminal.cols
      const cellHeight =
        coreCell?.height && coreCell.height > 0
          ? coreCell.height
          : screenRect.height / terminal.rows
      const palette = readPillPalette()

      for (const rect of rects) {
        const px = rect.colStart * cellWidth + 0.5
        const py = rect.row * cellHeight + 1.5
        const pw = Math.max(4, (rect.colEnd - rect.colStart) * cellWidth - 1)
        const ph = Math.max(4, cellHeight - 3)
        drawRoundedMaskPill(ctx, px, py, pw, ph, palette)
      }
    }

    paint()

    const disposables = [
      terminal.onRender(() => paint()),
      terminal.onWriteParsed(() => paint()),
      terminal.onScroll(() => paint()),
      terminal.onResize(() => paint())
    ]
    const unsubscribeMatcher = subscribeBroadcastMatcher(() => paint())
    const resizeObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(() => paint()) : null
    resizeObserver?.observe(pane.container)

    return () => {
      disposed = true
      for (const disposable of disposables) {
        disposable.dispose()
      }
      unsubscribeMatcher()
      resizeObserver?.disconnect()
    }
  }, [pane])

  return (
    <canvas
      ref={canvasRef}
      data-testid="terminal-broadcast-overlay"
      aria-hidden="true"
      className="pointer-events-none absolute z-10"
    />
  )
})

export const TerminalBroadcastOverlays = memo(function TerminalBroadcastOverlays({
  panes
}: {
  panes: readonly ManagedPane[]
}): React.JSX.Element | null {
  const settings = useBroadcastModeSettings()
  if (!settings.enabled || panes.length === 0) {
    return null
  }
  return (
    <>
      {panes.map((pane) =>
        createPortal(<PaneTerminalBroadcastCanvas key={pane.id} pane={pane} />, pane.container)
      )}
    </>
  )
})
