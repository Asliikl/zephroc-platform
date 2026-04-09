import { useState, useRef, useCallback, useMemo } from 'react';
import JSZip from 'jszip';
import { useI18n } from '../i18n/index.jsx';
import ImagePreview from './ImagePreview';
import WizardProgressBar from './wizard/WizardProgressBar';
import WizardStepCard from './wizard/WizardStepCard.jsx';
import {
  IconImage,
  IconRuler,
  IconSmartphone,
  IconTablet,
  IconLoader,
  IconPackage,
  IconPalette,
  IconXCircle,
} from './icons.jsx';
import './ScreenshotResizer.css';
import './wizard/wizard.css';

const SIZE_PRESETS = {
  iphone: [
    { label: '1242 × 2688', w: 1242, h: 2688 },
    { label: '2688 × 1242', w: 2688, h: 1242 },
    { label: '1284 × 2778', w: 1284, h: 2778 },
    { label: '2778 × 1284', w: 2778, h: 1284 },
  ],
  ipad: [
    { label: '2064 × 2752', w: 2064, h: 2752 },
    { label: '2752 × 2064', w: 2752, h: 2064 },
    { label: '2048 × 2732', w: 2048, h: 2732 },
    { label: '2732 × 2048', w: 2732, h: 2048 },
  ],
};

export { SIZE_PRESETS };

function resizeImage(file, targetW, targetH) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to resize'));
      }, file.type || 'image/png');
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export default function ScreenshotResizer() {
  const { t } = useI18n();
  const fileInputRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [deviceType, setDeviceType] = useState('iphone');
  const [selectedSize, setSelectedSize] = useState(0);
  const [resizedImages, setResizedImages] = useState([]);
  const [isResizing, setIsResizing] = useState(false);
  const [previewSrc, setPreviewSrc] = useState(null);
  const [step, setStep] = useState(0);

  const stepLabels = useMemo(
    () => [
      t('resizer.wizard.stepUpload'),
      t('resizer.wizard.stepSize'),
      t('resizer.wizard.stepReview'),
      t('resizer.wizard.stepResults'),
    ],
    [t],
  );

  const presets = SIZE_PRESETS[deviceType];
  const preset = presets[selectedSize];

  const uploadSummary = t('resizer.wizard.summaryFiles', { count: files.length });
  const sizeSummary = t('resizer.wizard.summarySize', {
    device: deviceType === 'iphone' ? 'iPhone' : 'iPad',
    label: preset.label,
  });

  const handleFileChange = (e) => {
    const newFiles = Array.from(e.target.files).filter((f) => f.type.startsWith('image/'));
    setFiles((prev) => [...prev, ...newFiles].slice(0, 20));
    setResizedImages([]);
    e.target.value = '';
  };

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    setFiles((prev) => [...prev, ...dropped].slice(0, 20));
    setResizedImages([]);
  }, []);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
  }, []);

  const removeFile = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setResizedImages([]);
  };

  const handleResize = async () => {
    if (files.length === 0) return;
    setStep(3);
    setIsResizing(true);
    setResizedImages([]);

    const p = SIZE_PRESETS[deviceType][selectedSize];
    const results = [];

    for (const file of files) {
      try {
        const blob = await resizeImage(file, p.w, p.h);
        results.push({ name: file.name, blob, url: URL.createObjectURL(blob) });
      } catch {
        results.push({ name: file.name, blob: null, url: null, error: true });
      }
    }

    setResizedImages(results);
    setIsResizing(false);
  };

  const handleDownloadZip = async () => {
    const valid = resizedImages.filter((r) => r.blob);
    if (valid.length === 0) return;

    const zip = new JSZip();
    valid.forEach((r) => {
      zip.file(r.name, r.blob);
    });
    const blob = await zip.generateAsync({ type: 'blob' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    const pr = SIZE_PRESETS[deviceType][selectedSize];
    link.download = `resized-${pr.w}x${pr.h}.zip`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const handleNewRun = () => {
    setStep(0);
    setFiles([]);
    setResizedImages([]);
    setSelectedSize(0);
    setDeviceType('iphone');
  };

  const canNext0 = files.length > 0;
  const canResize = files.length > 0 && !isResizing;

  const showPostFlow = step >= 3;

  return (
    <main className="main-content main-content--page main-content--tool-wizard">
      <div className="generator-wizard-workspace">
        <div
          className={`generator-wizard-flow${showPostFlow ? ' generator-wizard-flow--wide' : ''}${
            step === 0 ? ' generator-wizard-flow--upload' : ''
          }${step === 1 ? ' generator-wizard-flow--lang' : ''}${step === 2 ? ' generator-wizard-flow--review' : ''}`}
        >
          <WizardProgressBar steps={stepLabels} currentIndex={step >= 3 ? 3 : step} />

          {step > 0 && step < 3 && (
            <div className="wizard-summaries">
              <button type="button" className="wizard-summary-chip" onClick={() => !isResizing && setStep(0)} disabled={isResizing}>
                <span className="wizard-summary-chip-num">1</span>
                {uploadSummary}
              </button>
              {step > 1 && (
                <button type="button" className="wizard-summary-chip" onClick={() => !isResizing && setStep(1)} disabled={isResizing}>
                  <span className="wizard-summary-chip-num">2</span>
                  {sizeSummary}
                </button>
              )}
            </div>
          )}

          {step === 0 && (
            <WizardStepCard title={t('resizer.wizard.cardUploadTitle')} description={t('resizer.wizard.cardUploadDesc')}>
              <div className="resizer-section resizer-section--wizard">
                <div
                  className="drop-zone"
                  onClick={() => fileInputRef.current?.click()}
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                >
                  <div className="drop-zone-content">
                    <svg className="drop-zone-icon" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
                    <p>{t('resizer.dropText')}</p>
                    <span className="drop-hint">{t('resizer.dropHint')}</span>
                  </div>
                  <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={handleFileChange} style={{ display: 'none' }} />
                </div>

                {files.length > 0 && (
                  <div className="resizer-preview-grid">
                    {files.map((file, i) => (
                      <div key={`${file.name}-${i}`} className="resizer-preview-item">
                        <img src={URL.createObjectURL(file)} alt={file.name} />
                        <button type="button" className="remove-btn" onClick={() => removeFile(i)}>
                          ✕
                        </button>
                        <span className="file-name">{file.name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="wizard-actions">
                <button type="button" className="wizard-btn wizard-btn--primary" disabled={!canNext0} onClick={() => setStep(1)}>
                  {t('wizard.next')}
                </button>
              </div>
            </WizardStepCard>
          )}

          {step === 1 && (
            <WizardStepCard title={t('resizer.wizard.cardSizeTitle')} description={t('resizer.wizard.cardSizeDesc')}>
              <div className="resizer-section resizer-section--wizard">
                <div className="device-toggle">
                  <button
                    type="button"
                    className={`device-btn ${deviceType === 'iphone' ? 'active' : ''}`}
                    onClick={() => {
                      setDeviceType('iphone');
                      setSelectedSize(0);
                      setResizedImages([]);
                    }}
                  >
                    <IconSmartphone size={16} aria-hidden /> iPhone
                  </button>
                  <button
                    type="button"
                    className={`device-btn ${deviceType === 'ipad' ? 'active' : ''}`}
                    onClick={() => {
                      setDeviceType('ipad');
                      setSelectedSize(0);
                      setResizedImages([]);
                    }}
                  >
                    <IconTablet size={16} aria-hidden /> iPad / Tablet
                  </button>
                </div>

                <div className="size-options">
                  {presets.map((p, i) => (
                    <label key={p.label} className={`size-chip ${selectedSize === i ? 'selected' : ''}`}>
                      <input
                        type="radio"
                        name="sizePreset"
                        checked={selectedSize === i}
                        onChange={() => {
                          setSelectedSize(i);
                          setResizedImages([]);
                        }}
                      />
                      <span>{p.label}px</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="wizard-actions">
                <button type="button" className="wizard-btn" onClick={() => setStep(0)}>
                  {t('wizard.back')}
                </button>
                <button type="button" className="wizard-btn wizard-btn--primary" onClick={() => setStep(2)}>
                  {t('wizard.next')}
                </button>
              </div>
            </WizardStepCard>
          )}

          {step === 2 && (
            <WizardStepCard
              title={t('resizer.wizard.cardReviewTitle')}
              description={t('resizer.wizard.cardReviewDesc')}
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
                      <span className="wizard-review-stat-label">{t('resizer.uploadTitle')}</span>
                      <span className="wizard-review-stat-value">{uploadSummary}</span>
                    </span>
                  </div>
                  <div className="wizard-review-stat">
                    <span className="wizard-review-stat-icon" aria-hidden>
                      <IconRuler size={15} />
                    </span>
                    <span className="wizard-review-stat-text">
                      <span className="wizard-review-stat-label">{t('resizer.sizeTitle')}</span>
                      <span className="wizard-review-stat-value">
                        {preset.label}px — {deviceType === 'iphone' ? 'iPhone' : 'iPad'}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="wizard-actions wizard-review-actions">
                  <button
                    type="button"
                    className="generate-btn wizard-review-generate-btn wizard-review-generate-btn--narrow"
                    onClick={handleResize}
                    disabled={!canResize}
                  >
                    {isResizing ? (
                      <>
                        <IconLoader className="inline-spin ui-icon" size={18} aria-hidden /> {t('resizer.resizing')}
                      </>
                    ) : (
                      t('resizer.resizeButton', { count: files.length })
                    )}
                  </button>
                </div>
              </div>
            </WizardStepCard>
          )}

          {showPostFlow && (
            <div className={`generator-wizard-post${isResizing ? ' generator-wizard-post--loading' : ' generator-wizard-post--results'}`}>
              {isResizing && (
                <div className="wizard-loading-banner">
                  <div className="wizard-loading-banner-head">
                    <h2 className="wizard-loading-banner-title">{t('resizer.wizard.loadingTitle')}</h2>
                    <p className="wizard-loading-banner-desc">{t('resizer.wizard.loadingDesc')}</p>
                  </div>
                  <div className="wizard-loading-body">
                    <div className="wizard-loading-hero" aria-live="polite">
                      <IconLoader className="inline-spin ui-icon wizard-loading-icon" size={40} aria-hidden />
                      <p className="wizard-loading-primary">{t('resizer.resizing')}</p>
                    </div>
                  </div>
                </div>
              )}

              {!isResizing && (
                <div className="wizard-results-toolbar">
                  <button type="button" className="wizard-btn wizard-btn--ghost" onClick={handleNewRun}>
                    {t('resizer.wizard.newRun')}
                  </button>
                </div>
              )}

              <div className="generator-wizard-results-body wizard-results-panel resizer-wizard-results">
                {!isResizing && resizedImages.length > 0 && (
                  <div className="resizer-section resizer-section--results">
                    <div className="section-header">
                      <h2 className="section-heading-with-icon">
                        <IconPalette size={20} aria-hidden /> {t('resizer.resultsTitle')}
                      </h2>
                      <button type="button" className="download-all-btn" onClick={handleDownloadZip}>
                        <IconPackage size={15} aria-hidden /> {t('resizer.downloadZip')}
                      </button>
                    </div>
                    <div className="resizer-results-grid">
                      {resizedImages.map((r, i) => (
                        <div key={i} className="resizer-result-item">
                          {r.url ? (
                            <>
                              <img src={r.url} alt={r.name} onClick={() => setPreviewSrc(r.url)} className="clickable-img" />
                              <span className="file-name">{r.name}</span>
                            </>
                          ) : (
                            <div className="resize-error">
                              <IconXCircle size={14} aria-hidden /> {r.name}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {!isResizing && resizedImages.length === 0 && (
                  <div className="generation-panel generation-panel--empty">
                    <div className="section-header">
                      <h2 className="section-heading-with-icon">
                        <IconPalette size={20} aria-hidden /> {t('resizer.resultsTitle')}
                      </h2>
                    </div>
                    <p className="empty-results-hint">{t('resizer.emptyHint')}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {previewSrc && <ImagePreview src={previewSrc} onClose={() => setPreviewSrc(null)} />}
    </main>
  );
}
