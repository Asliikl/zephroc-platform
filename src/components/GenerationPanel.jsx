import { useState, useMemo, useEffect, useRef } from 'react';
import JSZip from 'jszip';
import ImagePreview from './ImagePreview';
import { useI18n } from '../i18n/index.jsx';
import { SIZE_PRESETS } from './ScreenshotResizer';
import {
  generateToken,
  fetchApps,
  fetchEditableVersion,
  fetchVersionLocalizations,
  resolveDisplayType,
  resizeImageToBlob,
  uploadScreenshot,
} from '../services/appStoreConnect';
import './GenerationPanel.css';
import './ASOGenerator.css';
import {
  IconPalette,
  IconPackage,
  IconLoader,
  IconDownload,
  IconRefreshCw,
  IconSmartphone,
  IconTablet,
  IconCloudUpload,
  IconCheck,
  IconClock,
  IconXCircle,
  IconAlertTriangle,
  IconStopCircle,
  IconApple,
  IconCoins,
} from './icons.jsx';

function base64ToBlob(base64, mimeType) {
  const bytes = atob(base64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mimeType });
}

function getExt(mimeType) {
  return mimeType.includes('png') ? 'png' : 'jpg';
}

function LiveTimer({ startTime }) {
  const [elapsed, setElapsed] = useState(0);
  const rafRef = useRef(null);

  useEffect(() => {
    if (!startTime) return;
    const tick = () => {
      setElapsed(Math.floor((Date.now() - startTime) / 1000));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [startTime]);

  return <span className="timer-text">{elapsed}s</span>;
}

function CompletedTimer({ duration }) {
  return (
    <span className="timer-text completed">
      <IconCheck size={12} className="ui-icon" aria-hidden /> {(duration / 1000).toFixed(1)}s
    </span>
  );
}

export default function GenerationPanel({ results, statuses, imageStatuses, imageTimes, languages, screenshots, costPerImage, onRetryImage, onRetryLang, ascIssuerId, ascKeyId, ascP8Key, onOpenSettings }) {
  const { t } = useI18n();
  const [downloading, setDownloading] = useState({});
  const [previewSrc, setPreviewSrc] = useState(null);
  const hasAnyResult = Object.keys(statuses).length > 0;

  // ASC screenshot push state
  const [ascApps, setAscApps] = useState([]);
  const [selectedApp, setSelectedApp] = useState('');
  const [loadingApps, setLoadingApps] = useState(false);
  const [deviceCategory, setDeviceCategory] = useState('iphone');
  const [selectedSizeIdx, setSelectedSizeIdx] = useState(0);
  const [screenshotPushStatuses, setScreenshotPushStatuses] = useState({}); // { langCode: 'pending'|'pushing'|'done'|'error' }
  const [isPushingScreenshots, setIsPushingScreenshots] = useState(false);
  const [pushLog, setPushLog] = useState('');
  const pushCancelRef = useRef(false);

  const ascReady = ascIssuerId && ascKeyId && ascP8Key;
  const selectedSize = SIZE_PRESETS[deviceCategory]?.[selectedSizeIdx];
  const displayType = selectedSize ? resolveDisplayType(selectedSize.w, selectedSize.h) : null;

  const handleLoadApps = async () => {
    if (!ascReady) return;
    setLoadingApps(true);
    try {
      const token = await generateToken(ascIssuerId, ascKeyId, ascP8Key);
      const apps = await fetchApps(token);
      setAscApps(apps);
      if (apps.length > 0 && !selectedApp) setSelectedApp(apps[0].id);
    } catch (err) {
      setPushLog(err.message);
    } finally {
      setLoadingApps(false);
    }
  };

  // Push screenshots for a single language
  const pushLangScreenshots = async (langCode, token, versionLocalizationId) => {
    const langResults = results[langCode];
    if (!langResults || !Array.isArray(langResults)) throw new Error('No results');
    const validImages = langResults.filter((img) => img && img.data);
    if (validImages.length === 0) throw new Error('No valid images');

    for (let i = 0; i < validImages.length; i++) {
      const img = validImages[i];
      const blob = await resizeImageToBlob(img.data, img.mimeType, selectedSize.w, selectedSize.h);
      const ext = img.mimeType.includes('png') ? 'png' : 'jpg';
      const fileName = `${langCode}-${i + 1}.${ext}`;
      await uploadScreenshot(token, versionLocalizationId, displayType, blob, fileName);
    }
  };

  // Push for one language (from per-card button)
  const handlePushLang = async (langCode) => {
    if (!ascReady || !selectedApp || !displayType) return;

    setScreenshotPushStatuses((prev) => ({ ...prev, [langCode]: 'pushing' }));
    setPushLog('');

    try {
      const token = await generateToken(ascIssuerId, ascKeyId, ascP8Key);
      const version = await fetchEditableVersion(token, selectedApp);
      if (!version) throw new Error('No editable version found');

      const versionLocs = await fetchVersionLocalizations(token, version.id);
      let vLoc = versionLocs.find((l) => l.attributes.locale === langCode);

      if (!vLoc) {
        setPushLog(`⚠️ No localization found for ${langCode}, skipping.`);
        setScreenshotPushStatuses((prev) => ({ ...prev, [langCode]: 'error' }));
        return;
      }

      await pushLangScreenshots(langCode, token, vLoc.id);
      setScreenshotPushStatuses((prev) => ({ ...prev, [langCode]: 'done' }));
      setPushLog(`✅ ${langCode} pushed successfully`);
    } catch (err) {
      setScreenshotPushStatuses((prev) => ({ ...prev, [langCode]: 'error' }));
      setPushLog(`❌ ${langCode}: ${err.message}`);
    }
  };

  // Bulk push all languages
  const handlePushAllScreenshots = async (resumeMode = false) => {
    if (!ascReady || !selectedApp || !displayType) return;

    const doneLangs = languages.filter((l) => {
      const s = statuses[l.code];
      return s === 'done' || s === 'partial';
    });
    let langsToPush;
    if (resumeMode) {
      langsToPush = doneLangs.filter((l) => {
        const ps = screenshotPushStatuses[l.code];
        return !ps || ps === 'pending' || ps === 'error' || ps === 'stopped';
      });
    } else {
      langsToPush = doneLangs;
    }
    if (langsToPush.length === 0) return;

    pushCancelRef.current = false;
    setIsPushingScreenshots(true);
    if (!resumeMode) {
      setPushLog('');
      const init = {};
      langsToPush.forEach((l) => { init[l.code] = 'pending'; });
      setScreenshotPushStatuses(init);
    }

    try {
      const token = await generateToken(ascIssuerId, ascKeyId, ascP8Key);
      const version = await fetchEditableVersion(token, selectedApp);
      if (!version) {
        setPushLog((p) => p + '❌ No editable version found\n');
        setIsPushingScreenshots(false);
        return;
      }

      const versionLocs = await fetchVersionLocalizations(token, version.id);
      setPushLog((p) => p + `✅ Version: ${version.attributes?.versionString || version.id}\n\n`);

      for (const lang of langsToPush) {
        if (pushCancelRef.current) {
          const remaining = langsToPush.slice(langsToPush.indexOf(lang));
          setScreenshotPushStatuses((prev) => {
            const next = { ...prev };
            remaining.forEach((l) => { if (next[l.code] !== 'done') next[l.code] = 'stopped'; });
            return next;
          });
          setPushLog((p) => p + '\n⏹️ Stopped by user.\n');
          break;
        }

        const vLoc = versionLocs.find((l) => l.attributes.locale === lang.code);
        if (!vLoc) {
          setPushLog((p) => p + `⚠️ ${lang.name} [${lang.code}] — no localization, skipped\n`);
          setScreenshotPushStatuses((prev) => ({ ...prev, [lang.code]: 'error' }));
          continue;
        }

        setScreenshotPushStatuses((prev) => ({ ...prev, [lang.code]: 'pushing' }));
        setPushLog((p) => p + `⏳ ${lang.name} [${lang.code}]...\n`);

        try {
          await pushLangScreenshots(lang.code, token, vLoc.id);
          setScreenshotPushStatuses((prev) => ({ ...prev, [lang.code]: 'done' }));
          setPushLog((p) => p + `✅ ${lang.name} — done\n`);
        } catch (err) {
          setScreenshotPushStatuses((prev) => ({ ...prev, [lang.code]: 'error' }));
          setPushLog((p) => p + `❌ ${lang.name} — ${err.message}\n`);
        }
      }

      if (!pushCancelRef.current) {
        setPushLog((p) => p + '\n✅ All done!\n');
      }
    } catch (err) {
      setPushLog((p) => p + `\n❌ ${err.message}\n`);
    } finally {
      setIsPushingScreenshots(false);
    }
  };

  const handleStopPush = () => { pushCancelRef.current = true; };

  const pushDoneCount = Object.values(screenshotPushStatuses).filter((s) => s === 'done').length;
  const pushPendingCount = Object.values(screenshotPushStatuses).filter((s) => s === 'stopped' || s === 'error' || s === 'pending').length;
  const hasPendingPush = pushPendingCount > 0 && !isPushingScreenshots;

  const screenshotUrls = useMemo(() => {
    return screenshots.map((file) => URL.createObjectURL(file));
  }, [screenshots]);

  if (!hasAnyResult) {
    return (
      <div className="generation-panel generation-panel--empty">
        <div className="section-header">
          <h2 className="section-heading-with-icon">
            <IconPalette size={20} aria-hidden /> {t('results.title')}
          </h2>
        </div>
        <p className="empty-results-hint">{t('results.emptyHint')}</p>
      </div>
    );
  }

  const downloadLangZip = async (langCode) => {
    const images = results[langCode];
    if (!images || !Array.isArray(images)) return;
    const validImages = images.filter((img) => img && img.data);
    if (validImages.length === 0) return;

    setDownloading((prev) => ({ ...prev, [langCode]: true }));
    try {
      const zip = new JSZip();
      validImages.forEach((img, i) => {
        const ext = getExt(img.mimeType);
        zip.file(`${langCode}-${i + 1}.${ext}`, base64ToBlob(img.data, img.mimeType));
      });
      const blob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${langCode}.zip`;
      link.click();
      URL.revokeObjectURL(link.href);
    } finally {
      setDownloading((prev) => ({ ...prev, [langCode]: false }));
    }
  };

  const downloadAllZip = async () => {
    setDownloading((prev) => ({ ...prev, _all: true }));
    try {
      const zip = new JSZip();
      Object.entries(results).forEach(([langCode, images]) => {
        if (!Array.isArray(images)) return;
        const validImages = images.filter((img) => img && img.data);
        if (validImages.length === 0) return;
        const folder = zip.folder(langCode);
        validImages.forEach((img, i) => {
          const ext = getExt(img.mimeType);
          folder.file(`${langCode}-${i + 1}.${ext}`, base64ToBlob(img.data, img.mimeType));
        });
      });
      const blob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'screenshots.zip';
      link.click();
      URL.revokeObjectURL(link.href);
    } finally {
      setDownloading((prev) => ({ ...prev, _all: false }));
    }
  };

  const doneCount = Object.values(statuses).filter((s) => s === 'done').length;
  const totalSpent = Object.values(imageStatuses).reduce((sum, arr) => {
    return sum + (arr || []).filter((s) => s === 'done').length * costPerImage;
  }, 0);

  return (
    <div className="generation-panel">
      <div className="section-header">
        <h2 className="section-heading-with-icon">
          <IconPalette size={20} aria-hidden /> {t('results.title')}
        </h2>
        <div className="section-header-right">
          {totalSpent > 0 && (
            <span className="total-spent">
              <IconCoins size={15} aria-hidden /> {t('results.totalSpent', { cost: totalSpent.toFixed(3) })}
            </span>
          )}
          {doneCount > 0 && (
            <button className="download-all-btn" onClick={downloadAllZip} disabled={downloading._all}>
              {downloading._all ? (
                <>
                  <IconLoader className="inline-spin ui-icon" size={14} aria-hidden /> {t('results.preparing')}
                </>
              ) : (
                <>
                  <IconPackage size={15} aria-hidden /> {t('results.downloadAll')}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="results-grid">
        {languages.map((lang) => {
          const status = statuses[lang.code];
          if (!status) return null;
          const imgStatuses = imageStatuses[lang.code];
          const imgTimesArr = imageTimes[lang.code];
          const langResults = results[lang.code];

          return (
            <div key={lang.code} className={`result-card status-${status}`}>
              <div className="result-header">
                <span className="result-lang">{lang.name}</span>
                <span className="result-code">[{lang.code}]</span>
                <span className={`status-indicator ${status}`}>
                  {status === 'pending' && (
                    <>
                      <IconClock size={14} aria-hidden /> {t('results.pending')}
                    </>
                  )}
                  {status === 'generating' && (
                    <>
                      <IconLoader className="inline-spin ui-icon" size={14} aria-hidden /> {t('results.generating', { done: (imgStatuses || []).filter((s) => s === 'done').length, total: screenshots.length })}
                    </>
                  )}
                  {status === 'done' && (
                    <>
                      <IconCheck size={14} aria-hidden /> {t('results.done')}
                    </>
                  )}
                  {status === 'partial' && (
                    <>
                      <IconAlertTriangle size={14} aria-hidden /> {t('results.partial', { done: (imgStatuses || []).filter((s) => s === 'done').length, total: screenshots.length })}
                    </>
                  )}
                  {status === 'error' && (
                    <>
                      <IconXCircle size={14} aria-hidden /> {t('results.error')}
                    </>
                  )}
                </span>
                {(imgStatuses || []).some((s) => s === 'done') && (
                  <span className="lang-cost">${((imgStatuses || []).filter((s) => s === 'done').length * costPerImage).toFixed(3)}</span>
                )}
                {status === 'pending' && (
                  <span className="lang-cost estimated">~${(screenshots.length * costPerImage).toFixed(3)}</span>
                )}
                {status === 'done' && (
                  <button
                    className="download-lang-btn"
                    onClick={() => downloadLangZip(lang.code)}
                    disabled={downloading[lang.code]}
                  >
                    {downloading[lang.code] ? (
                      <>
                        <IconLoader className="inline-spin ui-icon" size={14} aria-hidden /> {t('results.downloadZip')}
                      </>
                    ) : (
                      <>
                        <IconDownload size={14} aria-hidden /> {t('results.downloadZip')}
                      </>
                    )}
                  </button>
                )}
                {status === 'done' && ascReady && selectedApp && displayType && (
                  <button
                    className="retry-lang-btn asc-push-lang-btn"
                    onClick={() => handlePushLang(lang.code)}
                    disabled={screenshotPushStatuses[lang.code] === 'pushing'}
                  >
                    {screenshotPushStatuses[lang.code] === 'pushing' ? (
                      <>
                        <IconLoader className="inline-spin ui-icon" size={14} aria-hidden /> {t('results.ascPushing')}
                      </>
                    ) : screenshotPushStatuses[lang.code] === 'done' ? (
                      <>
                        <IconCheck size={14} aria-hidden /> {t('results.ascPushDone')}
                      </>
                    ) : (
                      <>
                        <IconCloudUpload size={14} aria-hidden /> {t('results.ascPushLang')}
                      </>
                    )}
                  </button>
                )}
                {status === 'partial' && (
                  <>
                    <button
                      className="download-lang-btn"
                      onClick={() => downloadLangZip(lang.code)}
                      disabled={downloading[lang.code]}
                    >
                      {downloading[lang.code] ? (
                        <>
                          <IconLoader className="inline-spin ui-icon" size={14} aria-hidden /> {t('results.downloadZip')}
                        </>
                      ) : (
                        <>
                          <IconDownload size={14} aria-hidden /> {t('results.downloadZip')}
                        </>
                      )}
                    </button>
                    <button
                      className="retry-lang-btn"
                      onClick={() => onRetryLang(lang.code)}
                    >
                      <IconRefreshCw size={14} aria-hidden /> {t('results.retryErrors')}
                    </button>
                  </>
                )}
                {status === 'error' && (
                  <button
                    className="retry-lang-btn"
                    onClick={() => onRetryLang(lang.code)}
                  >
                    <IconRefreshCw size={14} aria-hidden /> {t('results.retry')}
                  </button>
                )}
              </div>

              <div className="result-images">
                {screenshots.map((_, i) => {
                  const imgStatus = imgStatuses?.[i] || 'pending';
                  const imgTime = imgTimesArr?.[i] || { start: null, end: null };
                  const imgResult = langResults?.[i];
                  const isDone = imgStatus === 'done' && imgResult && imgResult.data;
                  const isError = imgStatus === 'error';

                  if (isDone) {
                    return (
                      <div key={i} className="result-image-wrapper">
                        <img
                          src={`data:${imgResult.mimeType};base64,${imgResult.data}`}
                          alt={`${lang.name} screenshot ${i + 1}`}
                          onClick={() => setPreviewSrc(`data:${imgResult.mimeType};base64,${imgResult.data}`)}
                          className="clickable-img"
                        />
                        {imgTime.end && imgTime.start && (
                          <CompletedTimer duration={imgTime.end - imgTime.start} />
                        )}
                      </div>
                    );
                  }

                  if (isError) {
                    return (
                      <div key={i} className="result-image-wrapper placeholder-wrapper error-img">
                        <img src={screenshotUrls[i]} alt={`Error ${i + 1}`} className="blurred-placeholder" />
                        <div className="placeholder-overlay error-overlay">
                          <button className="retry-img-btn" onClick={() => onRetryImage(lang.code, i)} title={t('results.retryTitle')}>
                            <IconRefreshCw size={18} aria-hidden />
                          </button>
                        </div>
                        {imgTime.end && imgTime.start && (
                          <CompletedTimer duration={imgTime.end - imgTime.start} />
                        )}
                      </div>
                    );
                  }

                  // pending or generating
                  return (
                    <div key={i} className="result-image-wrapper placeholder-wrapper">
                      <img src={screenshotUrls[i]} alt={`Placeholder ${i + 1}`} className="blurred-placeholder" />
                      <div className="placeholder-overlay">
                        <div className="spinner" />
                        {imgStatus === 'generating' && imgTime.start && (
                          <LiveTimer startTime={imgTime.start} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {status === 'error' && !Array.isArray(langResults) && (
                <p className="error-text">{langResults?.error || t('results.unknownError')}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* ASC Screenshot Push Section */}
      {doneCount > 0 && (
        <div className="asc-screenshot-section">
          <h2 className="section-heading-with-icon">
            <IconApple size={20} aria-hidden /> {t('results.ascSection')}
          </h2>

          {!ascReady && (
            <p className="warning-text warning--inline">
              <IconAlertTriangle size={16} aria-hidden />
              <span>{t('results.ascMissing')}</span>
            </p>
          )}

          {ascReady && (
            <>
              <div className="asc-screenshot-config">
                <div className="asc-screenshot-row">
                  <button
                    className="aso-toggle-all-btn"
                    onClick={handleLoadApps}
                    disabled={loadingApps}
                  >
                    {loadingApps ? (
                      <IconLoader className="inline-spin ui-icon" size={16} aria-hidden />
                    ) : (
                      <IconRefreshCw size={16} aria-hidden />
                    )}{' '}
                    {t('results.ascLoadApps')}
                  </button>
                  {ascApps.length > 0 && (
                    <select
                      value={selectedApp}
                      onChange={(e) => setSelectedApp(e.target.value)}
                      className="model-select"
                    >
                      {ascApps.map((app) => (
                        <option key={app.id} value={app.id}>
                          {app.name} ({app.bundleId})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="asc-device-selector">
                  <label>{t('results.ascDeviceSize')}</label>
                  <div className="asc-device-tabs">
                    <button
                      className={`asc-device-tab ${deviceCategory === 'iphone' ? 'active' : ''}`}
                      onClick={() => { setDeviceCategory('iphone'); setSelectedSizeIdx(0); }}
                    >
                      <IconSmartphone size={16} aria-hidden /> {t('results.ascIphone')}
                    </button>
                    <button
                      className={`asc-device-tab ${deviceCategory === 'ipad' ? 'active' : ''}`}
                      onClick={() => { setDeviceCategory('ipad'); setSelectedSizeIdx(0); }}
                    >
                      <IconTablet size={16} aria-hidden /> {t('results.ascIpad')}
                    </button>
                  </div>
                  <div className="asc-size-options">
                    {SIZE_PRESETS[deviceCategory].map((size, i) => (
                      <label key={size.label} className={`asc-size-option ${selectedSizeIdx === i ? 'selected' : ''}`}>
                        <input
                          type="radio"
                          name="ascSize"
                          checked={selectedSizeIdx === i}
                          onChange={() => setSelectedSizeIdx(i)}
                        />
                        {size.label}
                      </label>
                    ))}
                  </div>
                  {!displayType && selectedSize && (
                    <p className="warning-text warning--inline">
                      <IconAlertTriangle size={16} aria-hidden />
                      <span>{t('results.ascNoDisplayType')}</span>
                    </p>
                  )}
                </div>
              </div>

              {selectedApp && displayType && (
                <div className="asc-push-action">
                  {isPushingScreenshots ? (
                    <button className="aso-btn stop-btn" onClick={handleStopPush}>
                      <IconStopCircle size={16} aria-hidden /> {t('results.ascStop')} ({pushDoneCount}/{languages.filter((l) => statuses[l.code] === 'done' || statuses[l.code] === 'partial').length})
                    </button>
                  ) : hasPendingPush ? (
                    <div className="asc-push-btn-group">
                      <button className="aso-btn generate-all-btn" onClick={() => handlePushAllScreenshots(true)}>
                        <IconRefreshCw size={16} aria-hidden /> {t('results.ascResume')}
                      </button>
                      <button className="aso-btn generate-all-btn" onClick={() => handlePushAllScreenshots(false)}>
                        <IconRefreshCw size={16} aria-hidden /> {t('results.ascRestart')}
                      </button>
                    </div>
                  ) : (
                    <button
                      className="aso-btn generate-all-btn"
                      onClick={() => handlePushAllScreenshots(false)}
                      disabled={doneCount === 0}
                    >
                      <IconCloudUpload size={16} aria-hidden /> {t('results.ascPushAll', { count: languages.filter((l) => statuses[l.code] === 'done' || statuses[l.code] === 'partial').length })}
                    </button>
                  )}
                </div>
              )}

              {pushLog && (
                <div className="asc-log">
                  <pre>{pushLog}</pre>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <ImagePreview src={previewSrc} alt="Generated screenshot" onClose={() => setPreviewSrc(null)} />
    </div>
  );
}
