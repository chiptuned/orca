import { Fragment, type ReactNode } from 'react'
import { formatRedactionPlaceholder } from '../../../../shared/broadcast-mode/broadcast-redactor'
import { useBroadcastMatchSpans, useBroadcastModeSettings } from './broadcast-mode-runtime'

type BroadcastRedactedTextProps = {
  text: string
  className?: string
}

export function BroadcastRedactedText({ text, className }: BroadcastRedactedTextProps): ReactNode {
  const broadcastSettings = useBroadcastModeSettings()
  const spans = useBroadcastMatchSpans(text)

  if (!broadcastSettings.enabled || spans.length === 0) {
    return text
  }

  const segments: ReactNode[] = []
  let cursor = 0
  for (let index = 0; index < spans.length; index += 1) {
    const span = spans[index]
    if (span.start > cursor) {
      segments.push(<Fragment key={`t-${cursor}`}>{text.slice(cursor, span.start)}</Fragment>)
    }
    const label = formatRedactionPlaceholder(span, 'bullets')
    segments.push(
      <span
        key={`r-${span.start}-${span.end}`}
        className={`orca-broadcast-pill ${className ?? ''}`}
      >
        {label}
      </span>
    )
    cursor = span.end
  }
  if (cursor < text.length) {
    segments.push(<Fragment key={`t-${cursor}`}>{text.slice(cursor)}</Fragment>)
  }

  return <>{segments}</>
}
