import type { BroadcastRuntimeContext, RedactionSpan } from './broadcast-mode-types'

const SECRET_ENV_KEY_RE =
  /(?:SECRET|TOKEN|API_?KEY|PASSWORD|PASSWD|PRIVATE_?KEY|CLIENT_SECRET|WEBHOOK(?:_SECRET)?|ACCESS_KEY|CREDENTIAL|SIGNING_KEY|DATABASE_URL|REDIS_URL|POSTGRES(?:_URL)?|MYSQL_URL|MONGODB_URI|DSN|COOKIE|AUTH_?KEY|ENCRYPTION_KEY|MASTER_KEY|SERVICE_ROLE_KEY|ANON_KEY|BEARER)/i

const PLACEHOLDER_VALUE_RE =
  /^(?:null|undefined|true|false|none|empty|redacted|example|changeme|placeholder|your[_-].*|<[^>]+>|\$\{[^}]+\}|%[A-Z0-9_]+%|\*+|•+|x+|X+)$/i

const PLACEHOLDER_EMAIL_DOMAIN_RE = /@(?:example\.(?:com|org|net)|localhost)$/i
const PURE_HEX_HASH_RE = /^(?:[0-9a-f]{32}|[0-9a-f]{40}|[0-9a-f]{64})$/i
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PEM_BLOCK_RE =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]{1,16384}?-----END [A-Z0-9 ]*PRIVATE KEY-----|-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g
const VENDOR_KEY_RE =
  /\b(?:sk-ant-(?:api\d+-|admin\d+-|oat\d+-|sid\d+-)?[A-Za-z0-9_-]{16,}|sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}|(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,}|(?:AKIA|ASIA|AROA|AIDA|ANPA|ANVA|APKA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|1\/\/[0-9A-Za-z_-]{20,}|(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}|whsec_[0-9A-Za-z]{16,}|xox[baprs]-[0-9A-Za-z-]{10,}|glpat-[A-Za-z0-9_-]{16,}|npm_[A-Za-z0-9]{20,}|pypi-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{20,}|lin_api_[A-Za-z0-9]{20,}|sbp_[A-Za-z0-9]{20,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|re_[A-Za-z0-9_]{16,}|dop_v1_[a-f0-9]{32,}|sntrys_[A-Za-z0-9_=+/]{20,})\b/g
const SLACK_WEBHOOK_RE = /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+/g
const AUTH_HEADER_VALUE_RE = /\b(?:Bearer|Basic)([ \t]+)([A-Za-z0-9._~+/=-]{12,})/gi
const URL_USERINFO_RE = /\b[a-zA-Z][a-zA-Z0-9+.-]{1,15}:\/\/([^\s/@:]+:[^\s/@]+)@/g
const URL_QUERY_SECRET_RE =
  /([?&](?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|token|secret|client[_-]?secret|key|auth|sig|signature|session|session[_-]?id|password|passwd|pwd|code)=)([^&#\s"'`<>]+)/gi
const ENV_ASSIGNMENT_RE =
  /(?<![?&])\b([A-Za-z_][A-Za-z0-9_.-]{1,63})([ \t]*=[ \t]*|[ \t]*:[ \t]+)(?:"([^"\r\n]{4,})"|'([^'\r\n]{4,})'|([^\s"'`,;}\])#]{4,}))/g
const OPAQUE_TOKEN_RE = /\b[A-Za-z0-9_+-]{32,}={0,2}(?![A-Za-z0-9_+=/-])/g

const EMAIL_RE = /(?:^|[^/\w])([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,15})(?![\w./])/g
const IPV4_RE =
  /(?:^|[^0-9A-Za-z.])((?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})(?![0-9A-Za-z.])/g
const IPV6_CANDIDATE_RE = /(?:^|[^0-9A-Fa-f:])([0-9A-Fa-f:]{3,39})(?![0-9A-Fa-f:])/g

function shannonEntropy(value: string): number {
  const counts = new Map<string, number>()
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i]!
    counts.set(ch, (counts.get(ch) ?? 0) + 1)
  }
  let entropy = 0
  for (const count of counts.values()) {
    const p = count / value.length
    entropy -= p * Math.log2(p)
  }
  return entropy
}

function isLikelyOpaqueSecret(token: string): boolean {
  if (PURE_HEX_HASH_RE.test(token) || UUID_RE.test(token)) {
    return false
  }
  if (/^(.)\1+$/.test(token)) {
    return false
  }
  let hasLower = false
  let hasUpper = false
  let hasDigit = false
  let hasSymbol = false
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i)
    if (code >= 97 && code <= 122) {
      hasLower = true
    } else if (code >= 65 && code <= 90) {
      hasUpper = true
    } else if (code >= 48 && code <= 57) {
      hasDigit = true
    } else {
      hasSymbol = true
    }
  }
  // Require digits or symbols alongside mixed classes so long CamelCase identifiers never trigger.
  if (!hasDigit && !hasSymbol) {
    return false
  }
  const classes = Number(hasLower) + Number(hasUpper) + Number(hasDigit) + Number(hasSymbol)
  return classes >= 3 && shannonEntropy(token) >= 3.8
}

function pushGroupMatches(
  out: RedactionSpan[],
  text: string,
  re: RegExp,
  groupIndex: number,
  category: RedactionSpan['category'],
  label: string,
  filter?: (value: string) => boolean
): void {
  re.lastIndex = 0
  let match = re.exec(text)
  while (match !== null) {
    const full = match[0]
    const captured = groupIndex === 0 ? full : match[groupIndex]
    if (captured && (!filter || filter(captured))) {
      const offsetInMatch = groupIndex === 0 ? 0 : full.lastIndexOf(captured)
      if (offsetInMatch !== -1) {
        const start = match.index + offsetInMatch
        out.push({ start, end: start + captured.length, category, label })
      }
    }
    if (full.length === 0) {
      re.lastIndex += 1
    }
    match = re.exec(text)
  }
}

export function collectSecretSpans(text: string): RedactionSpan[] {
  const spans: RedactionSpan[] = []
  pushGroupMatches(spans, text, PEM_BLOCK_RE, 0, 'secrets', 'PRIVATE KEY')
  pushGroupMatches(spans, text, JWT_RE, 0, 'secrets', 'TOKEN')
  pushGroupMatches(spans, text, VENDOR_KEY_RE, 0, 'secrets', 'API KEY')
  pushGroupMatches(spans, text, SLACK_WEBHOOK_RE, 0, 'secrets', 'WEBHOOK')
  pushGroupMatches(spans, text, AUTH_HEADER_VALUE_RE, 2, 'secrets', 'TOKEN', (val) => {
    return !PLACEHOLDER_VALUE_RE.test(val)
  })
  pushGroupMatches(spans, text, URL_USERINFO_RE, 1, 'secrets', 'CREDENTIALS')
  pushGroupMatches(spans, text, URL_QUERY_SECRET_RE, 2, 'secrets', 'SECRET', (val) => {
    return !PLACEHOLDER_VALUE_RE.test(val)
  })

  ENV_ASSIGNMENT_RE.lastIndex = 0
  let envMatch = ENV_ASSIGNMENT_RE.exec(text)
  while (envMatch !== null) {
    const key = envMatch[1] ?? ''
    const value = envMatch[3] ?? envMatch[4] ?? envMatch[5] ?? ''
    if (SECRET_ENV_KEY_RE.test(key) && value && !PLACEHOLDER_VALUE_RE.test(value)) {
      const offset = envMatch[0].lastIndexOf(value)
      if (offset !== -1) {
        const start = envMatch.index + offset
        spans.push({ start, end: start + value.length, category: 'secrets', label: 'SECRET' })
      }
    }
    envMatch = ENV_ASSIGNMENT_RE.exec(text)
  }

  const specificSpans = [...spans]
  pushGroupMatches(spans, text, OPAQUE_TOKEN_RE, 0, 'secrets', 'TOKEN', (token) => {
    return isLikelyOpaqueSecret(token)
  })
  // Drop opaque matches that overlap a more specific span (e.g. KEY=value or vendor prefix).
  return spans.filter((span, index) => {
    if (index < specificSpans.length) {
      return true
    }
    return !specificSpans.some((spec) => span.start < spec.end && span.end > spec.start)
  })
}

function isValidIpv6Address(candidate: string): boolean {
  const lower = candidate.toLowerCase()
  if (lower === '::1' || lower === '::' || !candidate.includes(':')) {
    return false
  }
  const doubleColons = candidate.split('::')
  if (doubleColons.length > 2) {
    return false
  }
  if (doubleColons.length === 1) {
    const groups = candidate.split(':')
    return groups.length === 8 && groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))
  }
  const left = doubleColons[0] ? doubleColons[0].split(':') : []
  const right = doubleColons[1] ? doubleColons[1].split(':') : []
  if (left.length + right.length > 7) {
    return false
  }
  return [...left, ...right].every((g) => /^[0-9a-f]{1,4}$/i.test(g))
}

export function collectEmailSpans(text: string): RedactionSpan[] {
  const spans: RedactionSpan[] = []
  pushGroupMatches(spans, text, EMAIL_RE, 1, 'emails', 'EMAIL', (email) => {
    return !PLACEHOLDER_EMAIL_DOMAIN_RE.test(email)
  })
  return spans
}

export function collectIpSpans(text: string): RedactionSpan[] {
  const spans: RedactionSpan[] = []
  pushGroupMatches(spans, text, IPV4_RE, 1, 'ips', 'IP', (ip) => {
    return ip !== '127.0.0.1' && ip !== '0.0.0.0' && ip !== '255.255.255.255'
  })
  pushGroupMatches(spans, text, IPV6_CANDIDATE_RE, 1, 'ips', 'IP', isValidIpv6Address)
  return spans
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function collectPathAndHostSpans(
  text: string,
  context: Pick<BroadcastRuntimeContext, 'localUsername' | 'localHostname' | 'sshHosts'>
): RedactionSpan[] {
  const spans: RedactionSpan[] = []
  const username = context.localUsername?.trim()
  if (username && username.length >= 3) {
    const escaped = escapeRegExp(username)
    const homeRe = new RegExp(
      `(?:^|[^\\w])(?:(?:/Users/|/home/|C:\\\\Users\\\\|C:/Users/|~)(${escaped}))(?=$|[/\\\\\\s"'\`:;,)])`,
      'g'
    )
    pushGroupMatches(spans, text, homeRe, 1, 'paths', 'USER')
    const promptUserRe = new RegExp(`(?:^|[^\\w])(${escaped})(?=@[A-Za-z0-9._-]+)`, 'g')
    pushGroupMatches(spans, text, promptUserRe, 1, 'paths', 'USER')
  }

  const hosts = new Set<string>()
  const hostname = context.localHostname?.trim()
  if (hostname && hostname.length >= 4 && hostname.toLowerCase() !== 'localhost') {
    hosts.add(hostname)
    const shortHost = hostname.split('.')[0]
    if (shortHost && shortHost.length >= 4 && shortHost.toLowerCase() !== 'localhost') {
      hosts.add(shortHost)
    }
  }
  for (const host of context.sshHosts ?? []) {
    const trimmed = host.trim()
    if (trimmed.length >= 3 && trimmed.toLowerCase() !== 'localhost' && trimmed !== '127.0.0.1') {
      hosts.add(trimmed)
    }
  }
  const sortedHosts = [...hosts].sort((a, b) => b.length - a.length)
  for (const host of sortedHosts) {
    const escaped = escapeRegExp(host)
    const hostRe = new RegExp(`(?<![A-Za-z0-9_.-])${escaped}(?![A-Za-z0-9_.-])`, 'gi')
    pushGroupMatches(spans, text, hostRe, 0, 'paths', 'HOST')
  }
  return spans
}

export function collectLiteralTermSpans(
  text: string,
  terms: readonly string[],
  category: RedactionSpan['category'],
  label: string,
  caseSensitive: boolean
): RedactionSpan[] {
  if (terms.length === 0 || !text) {
    return []
  }
  const spans: RedactionSpan[] = []
  const sorted = [...terms].sort((a, b) => b.length - a.length)
  const haystack = caseSensitive ? text : text.toLowerCase()
  for (const term of sorted) {
    const needle = caseSensitive ? term : term.toLowerCase()
    if (!needle) {
      continue
    }
    let idx = haystack.indexOf(needle)
    while (idx !== -1) {
      spans.push({ start: idx, end: idx + needle.length, category, label })
      idx = haystack.indexOf(needle, idx + needle.length)
    }
  }
  return spans
}
