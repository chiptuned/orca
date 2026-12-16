import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BROADCAST_MODE_SETTINGS,
  normalizeBroadcastModeSettings
} from './broadcast-mode-types'
import {
  compileBroadcastMatcher,
  isSensitiveFilePath,
  mergeRedactionSpans,
  redactUrlForDisplay
} from './broadcast-redactor'

const enabledSettings = (overrides = {}) =>
  normalizeBroadcastModeSettings({
    ...DEFAULT_BROADCAST_MODE_SETTINGS,
    enabled: true,
    ...overrides
  })

describe('compileBroadcastMatcher', () => {
  it('returns no matches when broadcast mode is disabled', () => {
    const matcher = compileBroadcastMatcher(DEFAULT_BROADCAST_MODE_SETTINGS, {
      localUsername: 'alice',
      knownSecrets: ['super-secret-value']
    })
    const input = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz012345 alice@corp.io 10.20.30.40'
    expect(matcher.findMatches(input)).toEqual([])
    expect(matcher.redactText(input)).toBe(input)
  })

  it('masks vendor API keys, JWTs, PEM blocks, and Bearer tokens while keeping Bearer prefix', () => {
    const matcher = compileBroadcastMatcher(enabledSettings())
    const text = [
      'ANTHROPIC=sk-ant-api03-fakeKey1234567890abcdef',
      'GH=ghp_fakeToken1234567890abcdef123456',
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.sig_fake_value_1234',
      '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----'
    ].join('\n')

    const redacted = matcher.redactText(text, 'label')
    expect(redacted).toContain('ANTHROPIC=[API KEY]')
    expect(redacted).toContain('GH=[API KEY]')
    expect(redacted).toContain('Authorization: Bearer [TOKEN]')
    expect(redacted).toContain('[PRIVATE KEY]')
    expect(redacted).not.toContain('sk-ant-api03')
    expect(redacted).not.toContain('ghp_fakeToken')
    expect(redacted).not.toContain('MIIEowIBAAKCAQEA')
  })

  it('masks only the value of secret KEY=VALUE pairs and URL credentials/query params', () => {
    const matcher = compileBroadcastMatcher(enabledSettings())
    const envLine = 'STRIPE_WEBHOOK_SECRET="my_custom_webhook_value_99" APP_ENV=production'
    expect(matcher.redactText(envLine, 'bullets')).toBe(
      'STRIPE_WEBHOOK_SECRET="••••••" APP_ENV=production'
    )

    const url = 'https://admin:s3cr3tPass@internal.corp.io/cb?token=tok_abc_12345&page=2'
    expect(redactUrlForDisplay(url, matcher)).toBe(
      'https://••••••@internal.corp.io/cb?token=••••••&page=2'
    )
  })

  it('does not false-positive on git SHAs, UUIDs, scoped packages, loopback IPs, or versions', () => {
    const matcher = compileBroadcastMatcher(enabledSettings())
    const safeText = [
      'commit ec4345587db9c1a2b3c4d5e6f7a8b9c0d1e2f3a4',
      'id 550e8400-e29b-41d4-a716-446655440000',
      'pkg @xterm/addon-webgl@0.20.0',
      'loopback http://127.0.0.1:5173 and 0.0.0.0 and ::1',
      'version v1.4.311 and 1.2.3.4.5',
      'time 21:24:50',
      'placeholder user@example.com dev@localhost',
      'identifier NativeChatTurnDiffsDeletedComponent'
    ].join(' | ')

    expect(matcher.findMatches(safeText)).toEqual([])
    expect(matcher.redactText(safeText)).toBe(safeText)
  })

  it('masks personal emails, non-loopback IPv4/IPv6, local user paths, SSH hosts, and custom terms', () => {
    const matcher = compileBroadcastMatcher(
      enabledSettings({
        customTerms: ['AcmeCorp', 'Project Phoenix']
      }),
      {
        localUsername: 'vince',
        localHostname: 'mac-studio.local',
        sshHosts: ['prod-eu-1.internal']
      }
    )

    const input =
      'vince@mac-studio % Mail alice.dev@acme-internal.io on 10.42.19.88 or 2001:db8:85a3::8a2e:370:7334 at /Users/vince/repos via prod-eu-1.internal (mac-studio.local) for Project Phoenix'
    const redacted = matcher.redactText(input, 'bullets')
    expect(redacted).toBe(
      '••••••@•••••• % Mail •••••• on •••••• or •••••• at /Users/••••••/repos via •••••• (••••••) for ••••••'
    )
  })

  it('respects category toggles and longest-first known secrets', () => {
    const matcher = compileBroadcastMatcher(
      enabledSettings({
        categories: {
          secrets: true,
          emails: false,
          ips: false,
          paths: false,
          custom: false
        }
      }),
      {
        knownSecrets: ['short1', 'short1-and-longer-secret']
      }
    )

    const input = 'key=short1-and-longer-secret email=dev@corp.io ip=10.0.0.5'
    const redacted = matcher.redactText(input, 'bullets')
    expect(redacted).toBe('key=•••••• email=dev@corp.io ip=10.0.0.5')
  })

  it('merges overlapping spans deterministically with higher priority and longer span winning', () => {
    const merged = mergeRedactionSpans(
      [{ start: 5, end: 15, category: 'emails', label: 'EMAIL' }],
      [
        { start: 0, end: 20, category: 'secrets', label: 'SECRET' },
        { start: 22, end: 28, category: 'ips', label: 'IP' }
      ]
    )
    expect(merged).toEqual([
      { start: 0, end: 20, category: 'secrets', label: 'SECRET' },
      { start: 22, end: 28, category: 'ips', label: 'IP' }
    ])
  })

  it('handles large 100KB input cleanly without crashing or false positives', () => {
    const matcher = compileBroadcastMatcher(enabledSettings())
    const chunk = 'normal log line commit ec4345587db9c1a2b3c4d5e6f7a8b9c0d1e2f3a4 ok\n'
    const big = `${chunk.repeat(1400)}TOKEN=super_secret_payload_value_12345\n`
    const matches = matcher.findMatches(big)
    expect(matches).toHaveLength(1)
    expect(big.slice(matches[0]!.start, matches[0]!.end)).toBe('super_secret_payload_value_12345')
  })
})

describe('isSensitiveFilePath', () => {
  it('flags .env and private key files while allowing .env.example templates', () => {
    expect(isSensitiveFilePath('/Users/alice/app/.env')).toBe(true)
    expect(isSensitiveFilePath('/Users/alice/app/.env.production.local')).toBe(true)
    expect(isSensitiveFilePath('C:\\repo\\certs\\server.pem')).toBe(true)
    expect(isSensitiveFilePath('/home/alice/.ssh/id_ed25519')).toBe(true)
    expect(isSensitiveFilePath('/Users/alice/app/google-service-account.json')).toBe(true)

    expect(isSensitiveFilePath('/Users/alice/app/.env.example')).toBe(false)
    expect(isSensitiveFilePath('/Users/alice/app/.env.local.template')).toBe(false)
    expect(isSensitiveFilePath('/Users/alice/app/src/index.ts')).toBe(false)
  })
})
