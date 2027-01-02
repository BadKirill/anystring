import { useEffect, useState } from 'react'

import type { AppPreferences, Locale, Theme } from '../core/preferences'
import {
  bundledAppVersion,
  formatAppVersion,
  installedAppVersion,
} from '../platform/appVersion'
import { readPreferences, writePreferences } from '../storage/preferencesStore'
import { analyticsPreferenceOn, setAnalyticsEnabled } from '../storage/telemetryStore'
import { usePreferences } from '../state/usePreferences'
import { ConcertPitchControl } from './ConcertPitchControl'
import { Sheet } from './Sheet'
import { useUi } from './useUi'

const SITE_URL = 'https://anystring.app'
const REPO_URL = 'https://github.com/BadKirill/anystring'

function savePreferences(patch: Partial<AppPreferences>): void {
  writePreferences({ ...readPreferences(), ...patch })
}

function ChoiceRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly { id: T; label: string }[]
  onChange: (next: T) => void
}) {
  return (
    <div className="setting-choice" role="group" aria-label={label}>
      <p className="about-text">{label}</p>
      <div className="setting-options">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={option.id === value ? 'chip chip-selected' : 'chip'}
            aria-pressed={option.id === value}
            onClick={() => {
              onChange(option.id)
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function SettingSwitch({
  title,
  body,
  on,
  onToggle,
}: {
  title: string
  body: string
  on: boolean
  onToggle: () => void
}) {
  return (
    <div className="setting-switch">
      <div className="setting-switch-copy">
        <p className="setting-switch-title">{title}</p>
        <p className="setting-switch-body">{body}</p>
      </div>
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={on}
        aria-label={title}
        onClick={onToggle}
      >
        <span className="switch-knob" />
      </button>
    </div>
  )
}

function PreferenceControls() {
  const ui = useUi()
  const preferences = usePreferences()
  return (
    <>
      <ChoiceRow<Locale>
        label={ui.language}
        value={preferences.locale}
        options={[
          { id: 'en', label: ui.localeEn },
          { id: 'ru', label: ui.localeRu },
        ]}
        onChange={(locale) => {
          savePreferences({ locale })
        }}
      />
      <ChoiceRow<Theme>
        label={ui.theme}
        value={preferences.theme}
        options={[
          { id: 'dark', label: ui.themeDark },
          { id: 'light', label: ui.themeLight },
        ]}
        onChange={(theme) => {
          savePreferences({ theme })
        }}
      />
      <ConcertPitchControl />
      <SettingSwitch
        title={ui.hapticTitle}
        body={ui.hapticBody}
        on={preferences.hapticOnTune}
        onToggle={() => {
          savePreferences({ hapticOnTune: !preferences.hapticOnTune })
        }}
      />
      <SettingSwitch
        title={ui.noteSoundTitle}
        body={ui.noteSoundBody}
        on={preferences.noteSound}
        onToggle={() => {
          savePreferences({ noteSound: !preferences.noteSound })
        }}
      />
    </>
  )
}

function AnalyticsToggle() {
  const ui = useUi()
  const [analyticsOn, setAnalyticsOn] = useState(analyticsPreferenceOn)
  const [temporary, setTemporary] = useState(false)
  return (
    <>
      <SettingSwitch
        title={ui.analyticsTitle}
        body={ui.analyticsBody}
        on={analyticsOn}
        onToggle={() => {
          const saved = setAnalyticsEnabled(!analyticsOn)
          setTemporary(!saved)
          setAnalyticsOn(analyticsPreferenceOn())
        }}
      />
      {temporary && <p role="status">{ui.analyticsNotSaved}</p>}
    </>
  )
}

function AboutDisclosure() {
  const ui = useUi()
  return (
    <details className="about-disclosure" aria-label={ui.about}>
      <summary>{ui.about}</summary>
      <p className="about-text">{ui.aboutTitle}</p>
      <p className="about-text">{ui.aboutTagline}</p>
      <p className="about-text">{ui.aboutPrivacy}</p>
    </details>
  )
}

function SettingsLinks() {
  const ui = useUi()
  const links = [
    { label: ui.aboutPrivacyLink, href: `${SITE_URL}/privacy.html` },
    { label: ui.aboutSupportLink, href: `${SITE_URL}/support.html` },
    { label: ui.aboutSourceLink, href: REPO_URL },
  ]
  return (
    <div className="about-links">
      {links.map((link) => (
        <a
          key={link.href}
          className="about-link"
          href={link.href}
          target="_blank"
          rel="noreferrer"
        >
          {link.label}
        </a>
      ))}
    </div>
  )
}

export function AboutSheet({ onClose }: { onClose: () => void }) {
  const ui = useUi()
  const [label, setLabel] = useState(() => formatAppVersion(bundledAppVersion()))

  useEffect(() => {
    let alive = true
    void installedAppVersion().then((next) => {
      if (alive) setLabel(formatAppVersion(next))
    })
    return () => {
      alive = false
    }
  }, [])

  return (
    <Sheet title={ui.settings} onClose={onClose}>
      <PreferenceControls />
      <AnalyticsToggle />
      <AboutDisclosure />
      <p className="about-version">{`${ui.aboutVersion} ${label}`}</p>
      <SettingsLinks />
    </Sheet>
  )
}
