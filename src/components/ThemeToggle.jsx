import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import './ThemeToggle.css';

function IconMoon() {
  return (
    <svg className="theme-toggle__svg" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path
        d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
        fill="currentColor"
        opacity="0.95"
      />
      <circle cx="17" cy="6" r="0.9" fill="currentColor" opacity="0.5" />
      <circle cx="19" cy="9" r="0.55" fill="currentColor" opacity="0.35" />
    </svg>
  );
}

const SUN_OUTLINE_PATH =
  'M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0z';

function IconSunOutline({ compact = false }) {
  const className = compact
    ? 'theme-toggle__svg theme-toggle__svg--compact-sun'
    : 'theme-toggle__svg theme-toggle__svg--sun';
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        d={SUN_OUTLINE_PATH}
      />
    </svg>
  );
}

function IconMoonCompact() {
  return (
    <svg
      className="theme-toggle__svg theme-toggle__svg--compact-moon"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <path
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"
      />
    </svg>
  );
}

export default function ThemeToggle({ compact = false }) {
  const { t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';

  if (compact) {
    return (
      <button
        type="button"
        className={`theme-toggle theme-toggle--compact ${isLight ? 'theme-toggle--light' : 'theme-toggle--dark'}`}
        onClick={toggleTheme}
        aria-pressed={isLight}
        title={isLight ? t('header.themeUseDark') : t('header.themeUseLight')}
      >
        <span className="theme-toggle__compact-icon" aria-hidden>
          {isLight ? <IconSunOutline compact /> : <IconMoonCompact />}
        </span>
        <span className="sr-only">
          {isLight ? t('header.themeUseDark') : t('header.themeUseLight')}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`theme-toggle ${isLight ? 'theme-toggle--light' : 'theme-toggle--dark'}`}
      onClick={toggleTheme}
      aria-pressed={isLight}
      title={isLight ? t('header.themeUseDark') : t('header.themeUseLight')}
    >
      <span className="theme-toggle__track" aria-hidden>
        <span className="theme-toggle__thumb">
          {isLight ? <IconSunOutline /> : <IconMoon />}
        </span>
      </span>
      <span className="sr-only">
        {isLight ? t('header.themeUseDark') : t('header.themeUseLight')}
      </span>
    </button>
  );
}
