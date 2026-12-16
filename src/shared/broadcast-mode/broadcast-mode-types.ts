export type BroadcastRedactionCategory = 'secrets' | 'emails' | 'ips' | 'paths' | 'custom'

export const BROADCAST_REDACTION_CATEGORIES: readonly BroadcastRedactionCategory[] = [
  'secrets',
  'emails',
  'ips',
  'paths',
  'custom'
]

export type BroadcastModeSettings = {
  enabled: boolean
  categories: Record<BroadcastRedactionCategory, boolean>
  customTerms: string[]
  matchKnownSecrets: boolean
  shieldBrowserPanes: boolean
  shieldSensitiveFiles: boolean
  copyRedacted: boolean
}

export type BroadcastSafeRuntimeContext = {
  localUsername: string
  localHostname: string
  sshHosts: string[]
  hasKnownSecrets: boolean
}

export type BroadcastRuntimeContext = {
  localUsername?: string
  localHostname?: string
  sshHosts?: readonly string[]
  knownSecrets?: readonly string[]
}

export type RedactionSpan = {
  start: number
  end: number
  category: BroadcastRedactionCategory
  label: string
}

export type BroadcastRedactionStyle = 'bullets' | 'label' | 'same-length'

export type BroadcastMatcher = {
  readonly settings: BroadcastModeSettings
  findMatches: (text: string) => RedactionSpan[]
  redactText: (text: string, style?: BroadcastRedactionStyle) => string
}

export const DEFAULT_BROADCAST_MODE_SETTINGS: BroadcastModeSettings = {
  enabled: false,
  categories: {
    secrets: true,
    emails: true,
    ips: true,
    paths: true,
    custom: true
  },
  customTerms: [],
  matchKnownSecrets: true,
  shieldBrowserPanes: true,
  shieldSensitiveFiles: true,
  copyRedacted: true
}

export const BROADCAST_CATEGORY_LABELS: Record<BroadcastRedactionCategory, string> = {
  secrets: 'SECRET',
  emails: 'EMAIL',
  ips: 'IP',
  paths: 'HOST',
  custom: 'CUSTOM'
}

export function normalizeBroadcastCustomTerms(terms: readonly unknown[] | undefined): string[] {
  if (!Array.isArray(terms)) {
    return []
  }
  const seen = new Set<string>()
  const normalized: string[] = []
  for (const raw of terms) {
    if (typeof raw !== 'string') {
      continue
    }
    const trimmed = raw.trim()
    if (trimmed.length < 2) {
      continue
    }
    const dedupeKey = trimmed.toLowerCase()
    if (seen.has(dedupeKey)) {
      continue
    }
    seen.add(dedupeKey)
    normalized.push(trimmed)
  }
  return normalized
}

export function normalizeBroadcastModeSettings(
  raw?: Partial<BroadcastModeSettings> | null
): BroadcastModeSettings {
  const categories = raw?.categories
  return {
    enabled: raw?.enabled === true,
    categories: {
      secrets: categories?.secrets !== false,
      emails: categories?.emails !== false,
      ips: categories?.ips !== false,
      paths: categories?.paths !== false,
      custom: categories?.custom !== false
    },
    customTerms: normalizeBroadcastCustomTerms(raw?.customTerms),
    matchKnownSecrets: raw?.matchKnownSecrets !== false,
    shieldBrowserPanes: raw?.shieldBrowserPanes !== false,
    shieldSensitiveFiles: raw?.shieldSensitiveFiles !== false,
    copyRedacted: raw?.copyRedacted !== false
  }
}
