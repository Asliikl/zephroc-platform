import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n/index.jsx';
import ScreenshotUploader from '../ScreenshotUploader';
import LanguageSelector from '../LanguageSelector';
import WizardProgressBar from './WizardProgressBar';
import WizardStepCard from './WizardStepCard.jsx';
import { IconLoader, IconCode2, IconAlertTriangle, IconCoins, IconImage, IconGlobe } from '../icons.jsx';
import './wizard.css';

export default function GeneratorWizard({
  languages,
  screenshots,
  onScreenshotsChange,
  selectedLanguages,
  onSelectionChange,
  estimatedCost,
  costPerImage,
  onGenerate,
  isGenerating,
  spentCost,
  isViteDev,
  hasApiKey,
  resultsSlot,
}) {
  const { t } = useI18n();
  const [step, setStep] = useState(0);

  const stepLabels = useMemo(
    () => [
      t('wizard.stepUpload'),
      t('wizard.stepLang'),
      t('wizard.stepReview'),
      t('wizard.stepResults'),
    ],
    [t],
  );

  const progressIndex = useMemo(() => {
    if (step <= 2) return step;
    if (step === 3) return 3;
    return 4;
  }, [step]);

  useEffect(() => {
    if (isGenerating) setStep(3);
  }, [isGenerating]);

  useEffect(() => {
    if (!isGenerating && step === 3) setStep(4);
  }, [isGenerating, step]);

  const canNext0 = screenshots.length > 0;
  const canNext1 = selectedLanguages.length > 0;
  const canGenerate = !isGenerating && canNext0 && canNext1;

  const uploadSummary = t('wizard.summaryUpload', { count: screenshots.length });
  const langSummary = t('wizard.summaryLang', { count: selectedLanguages.length });

  const showPostFlow = step >= 3;

  return (
    <div className="generator-wizard-workspace generator-wizard-workspace--screenshot-gen">
      <div
        className={`generator-wizard-flow generator-wizard-flow--screenshot-gen${showPostFlow ? ' generator-wizard-flow--wide' : ''}${
          step === 0 ? ' generator-wizard-flow--upload' : ''
        }${step === 1 ? ' generator-wizard-flow--lang' : ''}${
          step === 2 ? ' generator-wizard-flow--review' : ''
        }`}
      >
        <WizardProgressBar steps={stepLabels} currentIndex={progressIndex} />

        {step > 0 && step < 4 && (
          <div className="wizard-summaries">
            <button type="button" className="wizard-summary-chip" onClick={() => !isGenerating && setStep(0)} disabled={isGenerating}>
              <span className="wizard-summary-chip-num">1</span>
              {uploadSummary}
            </button>
            {step > 1 && (
              <button type="button" className="wizard-summary-chip" onClick={() => !isGenerating && setStep(1)} disabled={isGenerating}>
                <span className="wizard-summary-chip-num">2</span>
                {langSummary}
              </button>
            )}
            {step > 2 && (
              <button type="button" className="wizard-summary-chip" onClick={() => !isGenerating && setStep(2)} disabled={isGenerating}>
                <span className="wizard-summary-chip-num">3</span>
                {t('wizard.summaryReviewChip')}
              </button>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="wizard-summaries">
            <button type="button" className="wizard-summary-chip" onClick={() => setStep(0)}>
              <span className="wizard-summary-chip-num">1</span>
              {uploadSummary}
            </button>
            <button type="button" className="wizard-summary-chip" onClick={() => setStep(1)}>
              <span className="wizard-summary-chip-num">2</span>
              {langSummary}
            </button>
            <button type="button" className="wizard-summary-chip" onClick={() => setStep(2)}>
              <span className="wizard-summary-chip-num">3</span>
              {t('wizard.summaryReviewChip')}
            </button>
          </div>
        )}

        {step === 0 && (
          <WizardStepCard title={t('wizard.cardUploadTitle')} description={t('wizard.cardUploadDesc')}>
            <ScreenshotUploader screenshots={screenshots} onScreenshotsChange={onScreenshotsChange} />
            <div className="wizard-actions">
              <button type="button" className="wizard-btn wizard-btn--primary" disabled={!canNext0} onClick={() => setStep(1)}>
                {t('wizard.next')}
              </button>
            </div>
          </WizardStepCard>
        )}

        {step === 1 && (
          <WizardStepCard title={t('wizard.cardLangTitle')} description={t('wizard.cardLangDesc')} flush>
            <LanguageSelector
              compactWizard
              languages={languages}
              selectedLanguages={selectedLanguages}
              onSelectionChange={onSelectionChange}
            />
            <div className="wizard-actions" style={{ padding: '0 18px 18px' }}>
              <button type="button" className="wizard-btn" onClick={() => setStep(0)}>
                {t('wizard.back')}
              </button>
              <button type="button" className="wizard-btn wizard-btn--primary" disabled={!canNext1} onClick={() => setStep(2)}>
                {t('wizard.next')}
              </button>
            </div>
          </WizardStepCard>
        )}

        {step === 2 && (
          <WizardStepCard
            title={t('wizard.cardReviewTitle')}
            description={t('wizard.cardReviewDesc')}
            headerEnd={
              <button type="button" className="wizard-btn" onClick={() => setStep(1)}>
                {t('wizard.back')}
              </button>
            }
          >
            <div className="wizard-review">
              <div className="wizard-review-stats">
                <div className="wizard-review-stat">
                  <span className="wizard-review-stat-icon" aria-hidden>
                    <IconImage size={15} />
                  </span>
                  <span className="wizard-review-stat-text">
                    <span className="wizard-review-stat-label">{t('uploader.title')}</span>
                    <span className="wizard-review-stat-value">{uploadSummary}</span>
                  </span>
                </div>
                <div className="wizard-review-stat">
                  <span className="wizard-review-stat-icon" aria-hidden>
                    <IconGlobe size={15} />
                  </span>
                  <span className="wizard-review-stat-text">
                    <span className="wizard-review-stat-label">{t('langSelector.title')}</span>
                    <span className="wizard-review-stat-value">{langSummary}</span>
                  </span>
                </div>
              </div>

              <div className="wizard-review-cost">
                <div className="wizard-review-cost-left">
                  <div className="wizard-review-cost-head">
                    <IconCoins size={16} className="wizard-review-cost-icon" aria-hidden />
                    <span className="wizard-review-cost-title">{t('wizard.estimatedLine')}</span>
                  </div>
                </div>
                <div className="wizard-review-cost-right">
                  <p className="wizard-review-cost-amount">${estimatedCost.toFixed(3)}</p>
                  <p className="wizard-review-cost-per">
                    {t('settings.costPerImage')}: <strong>${costPerImage.toFixed(3)}</strong>
                  </p>
                </div>
              </div>

              <div className="wizard-review-hints generate-hints">
                {isViteDev && !hasApiKey && (
                  <p className="hint hint--inline">
                    <IconCode2 size={15} aria-hidden />
                    <span>{t('generate.devMockHint')}</span>
                  </p>
                )}
                {!hasApiKey && !isViteDev && (
                  <p className="warning-text warning--inline">
                    <IconAlertTriangle size={16} aria-hidden />
                    <span>{t('generate.warningApiKey')}</span>
                  </p>
                )}
                {screenshots.length === 0 && (
                  <p className="warning-text warning--inline">
                    <IconAlertTriangle size={16} aria-hidden />
                    <span>{t('generate.warningScreenshots')}</span>
                  </p>
                )}
              </div>

              <div className="wizard-actions wizard-review-actions">
                <button
                  type="button"
                  className="generate-btn wizard-review-generate-btn wizard-review-generate-btn--narrow"
                  onClick={onGenerate}
                  disabled={!canGenerate}
                >
                  {t('generate.button', { count: selectedLanguages.length })}
                  {screenshots.length > 0 && selectedLanguages.length > 0 && (
                    <span className="estimated-cost"> — {t('generate.estimated', { cost: estimatedCost.toFixed(3) })}</span>
                  )}
                </button>
              </div>
            </div>
          </WizardStepCard>
        )}

        {showPostFlow && (
          <div className={`generator-wizard-post${step === 3 ? ' generator-wizard-post--loading' : ' generator-wizard-post--results'}`}>
            {step === 3 && (
              <div className="wizard-loading-banner">
                <div className="wizard-loading-banner-head">
                  <h2 className="wizard-loading-banner-title">{t('wizard.cardLoadingTitle')}</h2>
                  <p className="wizard-loading-banner-desc">{t('wizard.cardLoadingDesc')}</p>
                </div>
                <div className="wizard-loading-body">
                  <div className="wizard-loading-hero" aria-live="polite">
                    <IconLoader className="inline-spin ui-icon wizard-loading-icon" size={40} aria-hidden />
                    <p className="wizard-loading-primary">{t('generate.generating')}</p>
                  </div>
                  <p className="cost-tracker wizard-loading-cost">
                    <IconCoins size={16} aria-hidden />
                    <span
                      dangerouslySetInnerHTML={{
                        __html: t('generate.spent', { spent: spentCost.toFixed(3), total: estimatedCost.toFixed(3) }),
                      }}
                    />
                  </p>
                  <p className="wizard-loading-hint">{t('wizard.loadingHint')}</p>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="wizard-results-toolbar">
                <button type="button" className="wizard-btn wizard-btn--ghost" onClick={() => setStep(0)}>
                  {t('wizard.newRun')}
                </button>
              </div>
            )}

            <div className="generator-wizard-results-body wizard-results-panel">{resultsSlot}</div>
          </div>
        )}
      </div>
    </div>
  );
}
