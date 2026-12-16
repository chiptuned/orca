import { isEligibleLocalCertificateHost } from '../../../../../../shared/browser/navigation/browser-url'
import type { BroadcastMatcher } from '../../../../../../shared/broadcast-mode/broadcast-mode-types'
import { redactUrlForDisplay } from '../../../../../../shared/broadcast-mode/broadcast-redactor'

export type UnfocusedBrowserAddressParts = {
  host: string
  rest: string
}

/**
 * Format an unfocused address bar URL by hiding `https://` always and `http://` only on loopback hosts
 * (`localhost`, `127.0.0.0/8`, `[::1]`) so insecure public `http://` pages stay visually distinct.
 * Returns null for empty values, non-loopback `http://`, other schemes (`file:`, `data:`, `about:`, `chrome:`),
 * credentialed URLs, or drafts with surrounding whitespace.
 */
export function splitUnfocusedBrowserAddress(value: string): UnfocusedBrowserAddressParts | null {
  if (!value || value !== value.trim()) {
    return null
  }
  if (!/^https?:\/\//i.test(value)) {
    return null
  }
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return null
  }
  if (!parsed.host || parsed.username || parsed.password) {
    return null
  }
  if (parsed.protocol === 'http:') {
    if (!isEligibleLocalCertificateHost(parsed.hostname)) {
      return null
    }
  } else if (parsed.protocol !== 'https:') {
    return null
  }
  const pathname = parsed.pathname === '/' ? '' : parsed.pathname
  return {
    host: parsed.host,
    rest: `${pathname}${parsed.search}${parsed.hash}`
  }
}

export function getDisplayBrowserAddress(
  value: string,
  isEditing: boolean,
  matcher: BroadcastMatcher
): { displayedValue: string; unfocusedAddress: UnfocusedBrowserAddressParts | null } {
  const masked = !isEditing && matcher.settings.enabled
  const displayedValue = masked ? redactUrlForDisplay(value, matcher) : value
  const parts = !isEditing ? splitUnfocusedBrowserAddress(value) : null
  return {
    displayedValue,
    unfocusedAddress:
      parts && masked
        ? {
            host: matcher.redactText(parts.host, 'bullets'),
            rest: matcher.redactText(parts.rest, 'bullets')
          }
        : parts
  }
}
