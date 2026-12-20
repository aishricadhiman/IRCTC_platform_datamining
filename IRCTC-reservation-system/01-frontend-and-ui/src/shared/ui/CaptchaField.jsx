import { RefreshCw } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { Spinner } from './Feedback';

// Renders a captcha from useCaptcha(): image, refresh button and answer input.
export default function CaptchaField({ captcha, error, id = 'captcha', label }) {
  const { t } = useLanguage();
  return (
    <div className="captcha field">
      <label className="field-label" htmlFor={id}>
        {label ?? t('Enter Captcha')}
        <span className="required">*</span>
      </label>
      <div className="captcha-row">
        <div className="captcha-image" aria-live="polite">
          {captcha.loading ? (
            <Spinner size={22} label="Loading captcha" />
          ) : captcha.image ? (
            <img src={captcha.image} alt="Captcha: type the characters shown" draggable="false" />
          ) : (
            <span className="small muted">Unavailable</span>
          )}
        </div>
        <button type="button" className="icon-button" onClick={captcha.refresh} aria-label="Load a new captcha" title="Refresh captcha">
          <RefreshCw size={18} />
        </button>
        <input
          id={id}
          className="input"
          value={captcha.text}
          onChange={(e) => captcha.setText(e.target.value.toUpperCase())}
          placeholder={t('Captcha')}
          autoComplete="off"
          spellCheck="false"
          maxLength={8}
          aria-invalid={Boolean(error)}
          data-testid="captcha-input"
        />
      </div>
      {captcha.error && <span className="field-error">Could not load captcha. Click refresh to try again.</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
