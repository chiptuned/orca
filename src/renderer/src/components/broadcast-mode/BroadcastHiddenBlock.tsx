import { Shield, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

type BroadcastHiddenBlockProps = {
  label?: string
  description?: string
  canReveal?: boolean
  onRevealOnce?: () => void
  onDismiss?: () => void
  dismissLabel?: string
  className?: string
  compact?: boolean
}

export function BroadcastHiddenBlock({
  label,
  description,
  canReveal = false,
  onRevealOnce,
  onDismiss,
  dismissLabel,
  className = '',
  compact = false
}: BroadcastHiddenBlockProps) {
  const t = useTranslate()
  const resolvedLabel = label ?? t('broadcastMode.hidden.label', 'Hidden in Broadcast Mode')
  const actionHandler = onRevealOnce ?? onDismiss
  const actionText = dismissLabel ?? t('broadcastMode.hidden.revealOnce', 'Reveal for this session')

  if (compact) {
    return (
      <div
        className={`orca-broadcast-shield flex items-center justify-between gap-2 rounded-md border border-border/70 px-3 py-2 text-xs ${className}`}
      >
        <div className="flex min-w-0 items-center gap-2 text-foreground">
          <Shield className="size-3.5 shrink-0 text-destructive" />
          <span className="truncate font-medium">{resolvedLabel}</span>
        </div>
        {(canReveal || onDismiss) && actionHandler ? (
          <Button type="button" variant="outline" size="xs" onClick={actionHandler}>
            <Eye className="size-3" />
            {actionText}
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <div
      className={`orca-broadcast-shield flex flex-col items-center justify-center gap-3 p-6 text-center ${className}`}
    >
      <div className="flex size-10 items-center justify-center rounded-full border border-destructive/30 bg-destructive/15 text-destructive">
        <Shield className="size-5" />
      </div>
      <div className="max-w-sm space-y-1">
        <p className="text-sm font-medium text-foreground">{resolvedLabel}</p>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {(canReveal || onDismiss) && actionHandler ? (
        <Button type="button" variant="outline" size="sm" onClick={actionHandler}>
          <Eye className="size-3.5" />
          {actionText}
        </Button>
      ) : null}
    </div>
  )
}
