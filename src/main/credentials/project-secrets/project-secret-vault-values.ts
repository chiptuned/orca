import { getSecretStore, hasSecretStore } from '../../../shared/secure-storage/secret-store'
import type { PersistedSecretBindingsFile } from './project-secret-binding-types'
import { unsealProjectSecretString } from './project-secret-sealing'

/** Reads cached CLI secrets and locally sealed vault values strictly inside main; never triggers CLIs. */
export async function collectLocalVaultSecretValues(
  readFile: () => Promise<PersistedSecretBindingsFile>,
  cachedValues: readonly string[]
): Promise<string[]> {
  const secrets = new Set<string>(cachedValues)
  if (!hasSecretStore() || !getSecretStore().isEncryptionAvailable()) {
    return [...secrets]
  }
  try {
    const data = await readFile()
    for (const blob of Object.values(data.sealedBlobs)) {
      if (!blob) {
        continue
      }
      try {
        const plaintext = unsealProjectSecretString(blob)
        if (plaintext) {
          secrets.add(plaintext)
        }
      } catch {
        // Ignore locked or unreadable blobs without blocking Broadcast Mode.
      }
    }
  } catch {
    // Missing or unreadable file yields cached entries only.
  }
  return [...secrets]
}
