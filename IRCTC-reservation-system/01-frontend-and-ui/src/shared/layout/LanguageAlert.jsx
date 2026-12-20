import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import Modal from '../ui/Modal';
import { LogoMark } from './Logo';

// The welcome alert shown when the site is opened, like IRCTC's: pick Hindi or English.
// It appears once per browser session; the chosen language is remembered across visits.

const SESSION_KEY = 'irctc.languageAsked';

const alreadyAsked = () => {
  try {
    return sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    return false;
  }
};

export default function LanguageAlert() {
  const { setLanguage } = useLanguage();
  const [open, setOpen] = useState(() => !alreadyAsked());

  const choose = (code) => {
    setLanguage(code);
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      /* storage unavailable */
    }
    setOpen(false);
  };

  if (!open) return null;

  return (
    <Modal open title="Alert" size="lg" closeOnOverlay={false} className="language-alert">
      <div className="language-alert-body">
        <LogoMark size={96} />
        <span className="language-alert-brand">IRCTC</span>
        <p className="language-alert-title" lang="hi">आईआरसीटीसी में आपका स्वागत है</p>
        <p className="language-alert-title" lang="en">Welcome to IRCTC</p>
        <p className="language-alert-prompt" lang="hi">कृपया अपनी पसंदीदा भाषा का चयन करें</p>
        <p className="language-alert-prompt" lang="en">Please select your preferred language.</p>
        <hr className="divider" />
        <div className="language-alert-actions">
          <button type="button" className="btn btn-primary" lang="hi" onClick={() => choose('hi')} data-testid="choose-hindi">
            हिंदी
          </button>
          <button type="button" className="btn btn-primary" lang="en" onClick={() => choose('en')} data-testid="choose-english">
            English
          </button>
        </div>
      </div>
    </Modal>
  );
}
