import type {
  HostProjectSecretBinding,
  ProjectSecretCheckEntry
} from '../../../shared/project/secrets/project-secret-types'

export type PersistedSecretBindingsFile = {
  version: 1
  bindings: HostProjectSecretBinding[]
  /** Base64-encoded encrypted blobs keyed by `sealedRef`. Never leaves this host. */
  sealedBlobs: Record<string, string>
}

export type SetProjectSecretBindingInput =
  | {
      projectId: string
      name: string
      kind: 'host-vault'
      literalValue: string
    }
  | {
      projectId: string
      name: string
      kind: 'aws-secrets-manager'
      secretId: string
      jsonKey?: string
      region?: string
      profile?: string
    }
  | {
      projectId: string
      name: string
      kind: 'onepassword'
      reference: string
      account?: string
    }
  | {
      projectId: string
      name: string
      kind: 'host-env'
      envVarName: string
    }

export type ProjectSecretsReadinessSummary = {
  ready: boolean
  entries: ProjectSecretCheckEntry[]
  protectionGap: string | null
}
