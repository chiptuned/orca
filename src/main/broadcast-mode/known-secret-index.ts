import { readFile } from 'node:fs/promises'
import { collectLiteralTermSpans } from '../../shared/broadcast-mode/broadcast-patterns'
import type { RedactionSpan } from '../../shared/broadcast-mode/broadcast-mode-types'
import { getSecretStore, hasSecretStore } from '../../shared/secure-storage/secret-store'
import { parseStoredFile, type Stored } from '../bots/bot-tool-credential-envelope'
import { botToolCredentialsPath } from '../bots/bot-tool-credentials'
import { getHostProjectSecretBindingStore } from '../credentials/project-secrets/host-project-secret-binding-store'
import { readHostEntries } from '../mcp-servers/mcp-host-list'
import { mcpHostListFolder } from '../mcp-servers/mcp-host-list-folder'

const MIN_KNOWN_SECRET_LENGTH = 6

async function readStoredBotToolCredentials(folder: string): Promise<Stored> {
  try {
    const rawText = await readFile(botToolCredentialsPath(folder), 'utf8')
    return parseStoredFile(folder, rawText).stored
  } catch {
    return {}
  }
}

async function loadMcpCredentialSecrets(): Promise<string[]> {
  if (!hasSecretStore() || !getSecretStore().isEncryptionAvailable()) {
    return []
  }
  const values: string[] = []
  try {
    const folder = mcpHostListFolder()
    const { entries } = await readHostEntries(folder)
    let storedPromise: Promise<Stored> | null = null
    for (const { server } of entries) {
      if ('url' in server) {
        for (const val of Object.values(server.headers ?? {})) {
          if (val) {
            values.push(val)
          }
        }
        if (server.credential) {
          storedPromise ??= readStoredBotToolCredentials(folder)
          const stored = await storedPromise
          const entry = Object.hasOwn(stored, server.credential)
            ? stored[server.credential]?.entry
            : null
          if (entry && entry.kind !== 'oauth') {
            for (const val of Object.values(entry.headers)) {
              if (val) {
                values.push(val)
              }
            }
          }
        }
      } else {
        for (const val of Object.values(server.env ?? {})) {
          if (val) {
            values.push(val)
          }
        }
      }
    }
  } catch {
    // Missing MCP host file or locked keyring fails open with empty MCP secrets.
  }
  return values
}

/** Keeps known Project & MCP secret literals exclusively inside main (never sent over IPC). */
class KnownSecretIndex {
  private values: string[] = []
  private active = false
  private buildPromise: Promise<void> | null = null
  private generation = 0

  async configure(active: boolean): Promise<void> {
    this.active = active
    if (!active) {
      this.generation += 1
      this.values = []
      this.buildPromise = null
      return
    }
    await this.refresh()
  }

  async invalidate(): Promise<void> {
    this.generation += 1
    this.buildPromise = null
    if (!this.active) {
      this.values = []
      return
    }
    await this.refresh()
  }

  async ensureLoaded(): Promise<void> {
    if (!this.active) {
      return
    }
    if (this.values.length > 0) {
      return
    }
    await this.refresh()
  }

  private async refresh(): Promise<void> {
    if (!this.active) {
      return
    }
    if (this.buildPromise) {
      return this.buildPromise
    }
    const startGeneration = this.generation
    this.buildPromise = (async () => {
      try {
        const [projectSecrets, mcpSecrets] = await Promise.all([
          getHostProjectSecretBindingStore().getCachedOrLocalVaultSecretValues(),
          loadMcpCredentialSecrets()
        ])
        if (!this.active || this.generation !== startGeneration) {
          return
        }
        const unique = new Set<string>()
        for (const candidate of [...projectSecrets, ...mcpSecrets]) {
          if (candidate.length >= MIN_KNOWN_SECRET_LENGTH) {
            unique.add(candidate)
          }
        }
        this.values = [...unique].sort((a, b) => b.length - a.length)
      } finally {
        this.buildPromise = null
      }
    })()
    return this.buildPromise
  }

  hasSecrets(): boolean {
    return this.active && this.values.length > 0
  }

  getValuesForMainMatcher(): readonly string[] {
    return this.active ? this.values : []
  }

  findSpans(texts: readonly string[]): RedactionSpan[][] {
    if (!this.active || this.values.length === 0) {
      return texts.map(() => [])
    }
    return texts.map((text) =>
      text ? collectLiteralTermSpans(text, this.values, 'secrets', 'SECRET', true) : []
    )
  }
}

export const knownSecretIndex = new KnownSecretIndex()
