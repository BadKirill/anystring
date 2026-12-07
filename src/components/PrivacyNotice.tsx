import { useState } from 'react'

import {
  acceptPrivacyNotice,
  needsPrivacyNotice,
  readPrivacyAccepted,
} from '../storage/privacyNotice'
import { useUi } from './useUi'

const PRIVACY_POLICY_URL = 'https://anystring.app/privacy.html'

export function PrivacyNotice() {
  const ui = useUi()
  const [visible, setVisible] = useState(() => needsPrivacyNotice(readPrivacyAccepted()))

  if (!visible) {
    return null
  }
  return (
    <div className="privacy-notice">
      <p>{ui.privacyNotice}</p>
      <div className="privacy-notice-actions">
        <a
          className="about-link"
          href={PRIVACY_POLICY_URL}
          target="_blank"
          rel="noreferrer"
        >
          {ui.aboutPrivacyLink}
        </a>
        <button
          type="button"
          className="button-primary"
          onClick={() => {
            if (acceptPrivacyNotice()) {
              setVisible(false)
            }
          }}
        >
          {ui.privacyAgree}
        </button>
      </div>
    </div>
  )
}
