import { APP_STORE_URL, PLAY_STORE_URL } from '../platform/storeLinks'
import { useUi } from './useUi'

export function ReviewPrompt({ onClose }: { onClose: () => void }) {
  const ui = useUi()
  return (
    <div className="review-prompt">
      <p>{ui.reviewPrompt}</p>
      <div className="review-prompt-actions">
        <a className="about-link" href={APP_STORE_URL} target="_blank" rel="noreferrer">
          {ui.reviewAppStore}
        </a>
        <a className="about-link" href={PLAY_STORE_URL} target="_blank" rel="noreferrer">
          {ui.reviewPlayStore}
        </a>
        <button type="button" className="button-secondary" onClick={onClose}>
          {ui.close}
        </button>
      </div>
    </div>
  )
}
