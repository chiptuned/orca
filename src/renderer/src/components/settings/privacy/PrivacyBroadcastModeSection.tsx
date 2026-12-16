import { useState, type FormEvent } from 'react'
import { EyeOff, Plus, Radio, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useTranslate } from '@/i18n/use-translate'
import { useShortcutKeyDetails } from '@/lib/keyboard/useShortcutLabel'
import { appStoreActions } from '@/store/actions'
import {
  normalizeBroadcastCustomTerms,
  type BroadcastRedactionCategory
} from '../../../../../shared/broadcast-mode/broadcast-mode-types'
import {
  useBroadcastModeSettings,
  useBroadcastSettingsActions
} from '../../broadcast-mode/broadcast-mode-runtime'
import { BroadcastRedactedText } from '../../broadcast-mode/BroadcastRedactedText'
import { SettingsRow, SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { PRIVACY_SETTING_ANCHORS } from './privacy-search'

const CATEGORY_COPY: {
  key: BroadcastRedactionCategory
  label: string
  description: string
}[] = [
  {
    key: 'secrets',
    label: 'Secrets, API keys & tokens',
    description: 'Mask vendor tokens, bearer headers, PEM keys, URL credentials, and env secrets.'
  },
  {
    key: 'emails',
    label: 'Email addresses',
    description:
      'Mask personal and work emails across messages, terminal output, and account cards.'
  },
  {
    key: 'ips',
    label: 'IP addresses',
    description: 'Mask non-loopback IPv4 and IPv6 addresses in logs, chats, and editors.'
  },
  {
    key: 'paths',
    label: 'Home paths & SSH hosts',
    description: 'Mask local home directory usernames, local hostnames, and SSH hosts.'
  },
  {
    key: 'custom',
    label: 'Custom blocklist terms',
    description: 'Mask your exact blocked project names, client names, or internal domains.'
  }
]

export function PrivacyBroadcastModeSection(): React.JSX.Element {
  const t = useTranslate()
  const settings = useBroadcastModeSettings()
  const { updateBroadcastMode } = useBroadcastSettingsActions()
  const shortcut = useShortcutKeyDetails('view.toggleBroadcastMode')
  const [termDraft, setTermDraft] = useState('')

  const sampleText = [
    'OPENAI_API_KEY=sk-proj-demo9921AbCdEf123456',
    'alice@internal-corp.io',
    '10.42.19.88',
    '/Users/stream-demo/client-repo',
    settings.customTerms[0] ? settings.customTerms[0] : ''
  ]
    .filter(Boolean)
    .join('  ·  ')

  const handleAddTerm = (event: FormEvent): void => {
    event.preventDefault()
    const next = normalizeBroadcastCustomTerms([...settings.customTerms, termDraft])
    if (next.length !== settings.customTerms.length) {
      void updateBroadcastMode({ customTerms: next })
    }
    setTermDraft('')
  }

  const handleRemoveTerm = (termToRemove: string): void => {
    const next = settings.customTerms.filter((term) => term !== termToRemove)
    void updateBroadcastMode({ customTerms: next })
  }

  const handleCategoryToggle = (category: BroadcastRedactionCategory, checked: boolean): void => {
    void updateBroadcastMode({
      categories: {
        ...settings.categories,
        [category]: checked
      }
    })
  }

  return (
    <SettingsGroup
      id={PRIVACY_SETTING_ANCHORS.broadcastMode}
      title={t('broadcastMode.settings.title', 'Broadcast Mode')}
      description={t(
        'broadcastMode.settings.description',
        'Mask secrets, emails, IPs, paths, and browser content while screen sharing or streaming.'
      )}
    >
      <SettingsSwitchRow
        label={t('broadcastMode.settings.enableLabel', 'Enable Broadcast Mode')}
        description={t(
          'broadcastMode.settings.enableDescription',
          'Replaces detected sensitive values with opaque pills across chat, terminals, editors, and UI chrome.'
        )}
        checked={settings.enabled}
        onChange={(checked) => void updateBroadcastMode({ enabled: checked })}
      />

      <SettingsRow
        label={t('broadcastMode.settings.shortcutLabel', 'Toggle shortcut')}
        description={t(
          'broadcastMode.settings.shortcutDescription',
          'Quickly toggle Broadcast Mode from anywhere, including inside terminals and browser panes.'
        )}
        control={
          <div className="flex items-center gap-2">
            {shortcut.keys.length > 0 ? (
              <ShortcutKeyCombo keys={shortcut.keys} doubleTap={shortcut.doubleTap} />
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                appStoreActions.openSettingsTarget({ pane: 'shortcuts', repoId: null })
                appStoreActions.openSettingsPage()
              }}
            >
              {t('broadcastMode.settings.changeShortcut', 'Change')}
            </Button>
          </div>
        }
      />

      <div className="my-2 flex items-start gap-2 rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <Radio className="mt-0.5 size-3.5 shrink-0 text-destructive" />
        <span>
          {t(
            'broadcastMode.settings.honestNotice',
            'Best-effort presentation safeguard: pattern matching cannot catch arbitrary secrets inside images or obfuscated outputs, and underlying files or agent contexts are never modified.'
          )}
        </span>
      </div>

      {CATEGORY_COPY.map((item) => (
        <SettingsSwitchRow
          key={item.key}
          label={item.label}
          description={item.description}
          checked={settings.categories[item.key]}
          onChange={(checked) => handleCategoryToggle(item.key, checked)}
        />
      ))}

      <SettingsSwitchRow
        label={t('broadcastMode.settings.knownSecretsLabel', 'Match saved Project & MCP secrets')}
        description={t(
          'broadcastMode.settings.knownSecretsDescription',
          'Detect exact literal values already stored in Orca vaults without sending plaintext secrets outside the main process.'
        )}
        checked={settings.matchKnownSecrets}
        onChange={(checked) => void updateBroadcastMode({ matchKnownSecrets: checked })}
      />

      <SettingsSwitchRow
        label={t('broadcastMode.settings.browserShieldLabel', 'Shield browser & emulator panes')}
        description={t(
          'broadcastMode.settings.browserShieldDescription',
          'Cover embedded browser and mobile emulator viewports until revealed for this session and suppress password popups.'
        )}
        checked={settings.shieldBrowserPanes}
        onChange={(checked) => void updateBroadcastMode({ shieldBrowserPanes: checked })}
      />

      <SettingsSwitchRow
        label={t('broadcastMode.settings.sensitiveFilesLabel', 'Shield .env and private key files')}
        description={t(
          'broadcastMode.settings.sensitiveFilesDescription',
          'Hide contents of .env files, PEM/key files, and credential configs in editors and diffs until revealed.'
        )}
        checked={settings.shieldSensitiveFiles}
        onChange={(checked) => void updateBroadcastMode({ shieldSensitiveFiles: checked })}
      />

      <SettingsSwitchRow
        label={t('broadcastMode.settings.copyRedactedLabel', 'Redact copied text while active')}
        description={t(
          'broadcastMode.settings.copyRedactedDescription',
          'Sanitize text copied from code blocks, terminals, and editors while Broadcast Mode is on.'
        )}
        checked={settings.copyRedacted}
        onChange={(checked) => void updateBroadcastMode({ copyRedacted: checked })}
      />

      <div data-settings-row="" className="space-y-2 py-2.5">
        <div className="space-y-0.5">
          <div className="text-sm font-medium">
            {t('broadcastMode.settings.customTermsLabel', 'Custom blocklist terms')}
          </div>
          <p className="text-xs text-muted-foreground">
            {t(
              'broadcastMode.settings.customTermsDescription',
              'Case-insensitive terms (at least 2 characters) to always mask while Broadcast Mode is active.'
            )}
          </p>
        </div>
        <form onSubmit={handleAddTerm} className="flex items-center gap-2">
          <Input
            value={termDraft}
            onChange={(event) => setTermDraft(event.target.value)}
            placeholder={t(
              'broadcastMode.settings.customTermPlaceholder',
              'Add domain, customer, or codename…'
            )}
            className="max-w-xs"
          />
          <Button type="submit" variant="outline" size="sm" disabled={termDraft.trim().length < 2}>
            <Plus className="size-3.5" />
            {t('broadcastMode.settings.addTerm', 'Add')}
          </Button>
        </form>
        {settings.customTerms.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {settings.customTerms.map((term) => (
              <span
                key={term}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-xs text-foreground"
              >
                <span>{term}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveTerm(term)}
                  className="rounded-sm text-muted-foreground hover:text-foreground"
                  aria-label={`Remove ${term}`}
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div data-settings-row="" className="space-y-1.5 py-2.5">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <EyeOff className="size-3.5" />
          <span>{t('broadcastMode.settings.previewLabel', 'Live redaction preview')}</span>
        </div>
        <div
          data-testid="broadcast-live-preview"
          className="rounded-md border border-border/70 bg-muted/30 px-3 py-2 font-mono text-xs text-foreground"
        >
          <BroadcastRedactedText text={sampleText} />
        </div>
      </div>
    </SettingsGroup>
  )
}
