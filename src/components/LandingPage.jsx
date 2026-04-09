import { useI18n } from '../i18n/index.jsx';
import { IconGlobe, IconCrop, IconFileText } from './icons.jsx';
import './LandingPage.css';

const LANDING_CARDS = [
  { page: 'generator', Icon: IconGlobe, title: 'nav.generator', desc: 'landing.descGenerator' },
  { page: 'resizer', Icon: IconCrop, title: 'nav.resizer', desc: 'landing.descResizer' },
  { page: 'aso', Icon: IconFileText, title: 'nav.aso', desc: 'landing.descAso' },
];

export default function LandingPage({ onSelect }) {
  const { t } = useI18n();

  return (
    <main className="landing-page" role="main" aria-label={t('landing.aria')}>
      <div className="landing-inner">
        <p className="landing-eyebrow">{t('landing.eyebrow')}</p>
        <h2 className="landing-heading">{t('landing.title')}</h2>

        <div className="landing-cards">
          {LANDING_CARDS.map(({ page, Icon, title, desc }) => (
            <button
              key={page}
              type="button"
              className="landing-card"
              onClick={() => onSelect(page)}
            >
              <span className="landing-card-icon" aria-hidden>
                <Icon size={28} />
              </span>
              <span className="landing-card-label">{t(title)}</span>
              <span className="landing-card-desc">{t(desc)}</span>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
