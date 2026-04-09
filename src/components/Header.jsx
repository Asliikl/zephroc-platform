import { TR, GB } from 'country-flag-icons/react/1x1';
import { useI18n } from '../i18n/index.jsx';
import ThemeToggle from './ThemeToggle';
import { IconLayoutGrid } from './icons.jsx';
import './Header.css';

const LOCALE_FLAG = { tr: TR, gb: GB };

const SUBTITLE_BY_PAGE = {
  home: 'header.subtitle',
  generator: 'landing.descGenerator',
  resizer: 'landing.descResizer',
  aso: 'landing.descAso',
};

export default function Header({ onSettingsClick, hasApiKey, onDiscoverTools, onLogoClick, activePage = 'home' }) {
  const { t, locale, changeLocale, locales } = useI18n();

  return (
    <header className="app-header" role="banner">
      <div
        className={`header-inner header-inner--unified${onDiscoverTools ? ' header-inner--with-center' : ''}`}
      >
        <div className="header-brand">
          <button
            type="button"
            className="header-logo-btn"
            onClick={onLogoClick}
            aria-label={activePage === 'home' ? t('header.title') : t('header.goHome')}
          >
            <img
              className="header-logo"
              src="/logo.svg"
              alt=""
              width={40}
              height={40}
              decoding="async"
            />
          </button>
          <div className="header-titles">
            <h1 className="header-title">{t('header.title')}</h1>
            <p className="header-subtitle">{t(SUBTITLE_BY_PAGE[activePage] ?? 'header.subtitle')}</p>
          </div>
        </div>

        {onDiscoverTools && (
          <div className="header-center">
            <button
              type="button"
              className="header-discover-btn"
              onClick={onDiscoverTools}
            >
              <IconLayoutGrid className="header-discover-btn-icon" size={18} />
              <span>{t('landing.backToMenu')}</span>
            </button>
          </div>
        )}

        <div className="header-actions">
          <div className="locale-switcher" role="group" aria-label={t('header.localeGroup')}>
            {locales.map((l) => {
              const FlagSvg = LOCALE_FLAG[l.flagCode];
              return (
                <button
                  key={l.code}
                  type="button"
                  className={`locale-btn locale-btn--flag ${locale === l.code ? 'active' : ''}`}
                  onClick={() => changeLocale(l.code)}
                  aria-pressed={locale === l.code}
                  aria-label={l.label}
                  title={l.label}
                >
                  <span className="locale-btn-flag" aria-hidden>
                    {FlagSvg ? <FlagSvg className="locale-flag-svg" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          <ThemeToggle compact />
          <button
            type="button"
            className="settings-btn settings-btn--icon-only"
            onClick={onSettingsClick}
            aria-label={t('header.settings')}
            title={t('header.settings')}
          >
            <span className="settings-btn-icon" aria-hidden>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </span>
            {!hasApiKey && <span className="api-warning" aria-label={t('header.apiKeyMissing')}>!</span>}
          </button>
        </div>
      </div>
    </header>
  );
}


