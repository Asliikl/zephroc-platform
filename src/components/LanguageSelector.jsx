import { useState, useMemo, useEffect } from 'react';
import { useI18n } from '../i18n/index.jsx';
import { IconGlobe, IconSearch, IconChevronLeft, IconChevronRight } from './icons.jsx';
import './LanguageSelector.css';

const WIZARD_PAGE_SIZE = 9;

export default function LanguageSelector({
  languages,
  selectedLanguages,
  onSelectionChange,
  compactWizard = false,
}) {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const allSelected = selectedLanguages.length === languages.length;

  const filteredLanguages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return languages;
    return languages.filter(
      (l) => l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q),
    );
  }, [languages, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLanguages.length / WIZARD_PAGE_SIZE));

  useEffect(() => {
    setPage(1);
  }, [searchQuery]);

  useEffect(() => {
    setPage((p) => Math.min(Math.max(1, p), totalPages));
  }, [totalPages]);

  const pageSlice = useMemo(() => {
    const start = (page - 1) * WIZARD_PAGE_SIZE;
    return filteredLanguages.slice(start, start + WIZARD_PAGE_SIZE);
  }, [filteredLanguages, page]);

  const toggleAll = (e) => {
    e.stopPropagation();
    if (allSelected) {
      onSelectionChange([]);
    } else {
      onSelectionChange(languages.map((l) => l.code));
    }
  };

  const toggleLanguage = (code) => {
    if (selectedLanguages.includes(code)) {
      onSelectionChange(selectedLanguages.filter((c) => c !== code));
    } else {
      onSelectionChange([...selectedLanguages, code]);
    }
  };

  const listToRender = compactWizard ? pageSlice : languages;

  return (
    <div className={`language-section${compactWizard ? ' language-section--wizard' : ''}`}>
      <div
        className={compactWizard ? 'language-wizard-header' : 'accordion-header'}
        onClick={compactWizard ? undefined : () => setIsOpen(!isOpen)}
        role={compactWizard ? undefined : 'button'}
      >
        <div className="accordion-header-left">
          {!compactWizard && <span className={`accordion-arrow ${isOpen ? 'open' : ''}`}>▶</span>}
          <h2 className="accordion-title-with-icon">
            <IconGlobe size={18} aria-hidden />
            <span className="accordion-title-label">{t('langSelector.title')}</span>
          </h2>
          {!compactWizard && (
            <span className="count-badge">{selectedLanguages.length}/{languages.length}</span>
          )}
        </div>
        {compactWizard && (
          <>
            <div
              className="language-search-inline language-search-inline--wizard"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              role="presentation"
            >
              <label className="language-search-field language-search-field--header">
                <IconSearch size={15} className="language-search-icon" aria-hidden />
                <input
                  type="search"
                  className="language-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('langSelector.searchPlaceholderShort')}
                  autoComplete="off"
                  spellCheck="false"
                />
              </label>
            </div>
            <div
              className="language-wizard-tools-end"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              role="presentation"
            >
              <span className="count-badge">{selectedLanguages.length}/{languages.length}</span>
              <label className="language-select-all-label">
                <input
                  type="checkbox"
                  className="language-select-all-checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label={t('langSelector.toggleAllCheckboxAria')}
                />
                <span className="language-select-all-visual" aria-hidden />
              </label>
            </div>
          </>
        )}
        {!compactWizard && (
          <div className="accordion-header-right">
            <button type="button" className="toggle-all-btn" onClick={toggleAll}>
              {allSelected ? t('langSelector.deselectAll') : t('langSelector.selectAll')}
            </button>
          </div>
        )}
      </div>
      {(compactWizard || isOpen) && (
        <div className={compactWizard ? 'language-wizard-body' : 'accordion-body'}>
          {compactWizard && filteredLanguages.length === 0 ? (
            <p className="language-empty-hint">{t('langSelector.noSearchResults')}</p>
          ) : (
            <div className="language-grid">
              {listToRender.map((lang) => (
                <label
                  key={lang.code}
                  className={`language-chip ${selectedLanguages.includes(lang.code) ? 'selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    className="ui-checkbox"
                    checked={selectedLanguages.includes(lang.code)}
                    onChange={() => toggleLanguage(lang.code)}
                  />
                  <span className="chip-code">[{lang.code}]</span>
                  <span className="chip-name">{lang.name}</span>
                </label>
              ))}
            </div>
          )}
          {compactWizard && filteredLanguages.length > 0 && totalPages > 1 && (
            <div className="language-pagination">
              <button
                type="button"
                className="language-page-btn language-page-btn--icon"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label={t('langSelector.prevPage')}
              >
                <IconChevronLeft size={17} strokeWidth={1.75} className="language-page-btn-icon" />
              </button>
              <span className="language-page-indicator">
                {t('langSelector.pageIndicator', { current: page, total: totalPages })}
              </span>
              <button
                type="button"
                className="language-page-btn language-page-btn--icon"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label={t('langSelector.nextPage')}
              >
                <IconChevronRight size={17} strokeWidth={1.75} className="language-page-btn-icon" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
