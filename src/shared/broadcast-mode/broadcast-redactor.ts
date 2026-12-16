import {
  BROADCAST_CATEGORY_LABELS,
  type BroadcastMatcher,
  type BroadcastModeSettings,
  type BroadcastRedactionCategory,
  type BroadcastRedactionStyle,
  type BroadcastRuntimeContext,
  type RedactionSpan
} from './broadcast-mode-types'
import {
  collectEmailSpans,
  collectIpSpans,
  collectLiteralTermSpans,
  collectPathAndHostSpans,
  collectSecretSpans
} from './broadcast-patterns'

const CATEGORY_PRIORITY: Record<BroadcastRedactionCategory, number> = {
  secrets: 5,
  custom: 4,
  emails: 3,
  ips: 2,
  paths: 1
}

/** Merge two span collections into sorted, non-overlapping spans (earliest start, then highest priority, then longest). */
export function mergeRedactionSpans(
  primary: readonly RedactionSpan[],
  secondary: readonly RedactionSpan[] = []
): RedactionSpan[] {
  if (primary.length === 0 && secondary.length === 0) {
    return []
  }
  const combined = [...primary, ...secondary].filter((span) => span.end > span.start)
  combined.sort((a, b) => {
    if (a.start !== b.start) {
      return a.start - b.start
    }
    const prioDiff = CATEGORY_PRIORITY[b.category] - CATEGORY_PRIORITY[a.category]
    if (prioDiff !== 0) {
      return prioDiff
    }
    return b.end - b.start - (a.end - a.start)
  })
  const accepted: RedactionSpan[] = []
  let lastEnd = -1
  for (const span of combined) {
    if (span.start < lastEnd) {
      continue
    }
    accepted.push(span)
    lastEnd = span.end
  }
  return accepted
}

export function formatRedactionPlaceholder(
  span: RedactionSpan,
  style: BroadcastRedactionStyle = 'bullets'
): string {
  if (style === 'label') {
    return `[${span.label || BROADCAST_CATEGORY_LABELS[span.category]}]`
  }
  if (style === 'same-length') {
    return '•'.repeat(Math.max(1, span.end - span.start))
  }
  return '••••••'
}

export function applyRedactionSpans(
  text: string,
  spans: readonly RedactionSpan[],
  style: BroadcastRedactionStyle = 'bullets'
): string {
  if (spans.length === 0 || !text) {
    return text
  }
  let out = ''
  let cursor = 0
  for (const span of spans) {
    if (span.start < cursor || span.end > text.length) {
      continue
    }
    out += text.slice(cursor, span.start)
    out += formatRedactionPlaceholder(span, style)
    cursor = span.end
  }
  return out + text.slice(cursor)
}

export function compileBroadcastMatcher(
  settings: BroadcastModeSettings,
  context: BroadcastRuntimeContext = {}
): BroadcastMatcher {
  const knownSecrets =
    settings.matchKnownSecrets && settings.categories.secrets
      ? [...new Set((context.knownSecrets ?? []).filter((value) => value.length >= 6))].sort(
          (a, b) => b.length - a.length
        )
      : []

  const customTerms = settings.categories.custom
    ? settings.customTerms.filter((term) => term.length >= 2)
    : []

  const findMatches = (text: string): RedactionSpan[] => {
    if (!settings.enabled || !text) {
      return []
    }
    const candidates: RedactionSpan[] = []
    if (knownSecrets.length > 0) {
      candidates.push(...collectLiteralTermSpans(text, knownSecrets, 'secrets', 'SECRET', true))
    }
    if (settings.categories.secrets) {
      candidates.push(...collectSecretSpans(text))
    }
    if (settings.categories.custom && customTerms.length > 0) {
      candidates.push(...collectLiteralTermSpans(text, customTerms, 'custom', 'CUSTOM', false))
    }
    if (settings.categories.emails) {
      candidates.push(...collectEmailSpans(text))
    }
    if (settings.categories.ips) {
      candidates.push(...collectIpSpans(text))
    }
    if (settings.categories.paths) {
      candidates.push(...collectPathAndHostSpans(text, context))
    }
    return mergeRedactionSpans(candidates)
  }

  return {
    settings,
    findMatches,
    redactText: (text: string, style: BroadcastRedactionStyle = 'bullets'): string => {
      if (!settings.enabled || !text) {
        return text
      }
      return applyRedactionSpans(text, findMatches(text), style)
    }
  }
}

const SENSITIVE_ENV_EXAMPLE_RE =
  /^\.env(?:\.[^/\\]+)?\.(?:example|sample|template|dist|defaults?)$/i
const SENSITIVE_FILE_BASENAME_RE =
  /^(?:\.env(?:\..+)?|\.npmrc|\.netrc|\.pypirc|\.git-credentials|id_rsa(?:\.pub)?|id_ed25519(?:\.pub)?|id_ecdsa(?:\.pub)?|id_dsa(?:\.pub)?|.*credentials.*\.json|.*service-account.*\.json|secrets?\.ya?ml|secrets?\.json|secrets?\.toml)$/i
const SENSITIVE_FILE_EXT_RE = /\.(?:pem|key|p12|pfx|jks|keystore)$/i

export function isSensitiveFilePath(filePath: string): boolean {
  if (!filePath) {
    return false
  }
  const normalized = filePath.replace(/\\/g, '/')
  const baseName = normalized.slice(normalized.lastIndexOf('/') + 1)
  if (!baseName) {
    return false
  }
  if (SENSITIVE_ENV_EXAMPLE_RE.test(baseName)) {
    return false
  }
  if (SENSITIVE_FILE_BASENAME_RE.test(baseName)) {
    return true
  }
  return SENSITIVE_FILE_EXT_RE.test(baseName)
}

export function redactUrlForDisplay(rawUrl: string, matcher: BroadcastMatcher): string {
  if (!rawUrl) {
    return rawUrl
  }
  return matcher.redactText(rawUrl, 'bullets')
}
