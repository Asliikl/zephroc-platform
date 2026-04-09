import { useState, useCallback, useMemo, useRef } from 'react';
import { LANGUAGES } from '../data/languages';
import { generateASOText } from '../services/gemini';
import {
  generateToken,
  fetchApps,
  fetchAppInfos,
  fetchAppInfoLocalizations,
  fetchEditableVersion,
  fetchVersionLocalizations,
  pushLocalization,
} from '../services/appStoreConnect';
import { useI18n } from '../i18n/index.jsx';
import { isViteDev } from '../config/dev.js';
import LanguageSelector from './LanguageSelector';
import * as XLSX from 'xlsx';
import {
  IconLanguages,
  IconSparkles,
  IconLoader,
  IconRefreshCw,
  IconDownload,
  IconTarget,
  IconFileText,
  IconEye,
  IconPalette,
  IconChevronDown,
  IconChevronUp,
  IconFileJson,
  IconTable,
  IconSheet,
  IconClipboard,
  IconApple,
  IconAlertTriangle,
  IconCheck,
  IconXCircle,
  IconCloudUpload,
  IconStopCircle,
  IconCode2,
  IconSettings2,
  IconGlobe,
} from './icons.jsx';
import WizardProgressBar from './wizard/WizardProgressBar';
import WizardStepCard from './wizard/WizardStepCard.jsx';
import './wizard/wizard.css';
import './ASOGenerator.css';

const FIELDS = [
  { key: 'subtitle', max: 30, type: 'input' },
  { key: 'keywords', max: 100, type: 'input' },
  { key: 'promotional_text', max: 170, type: 'input' },
  { key: 'description', max: 4000, type: 'textarea' },
];

export default function ASOGenerator({ apiKey, textModel, asoPrompt, ascIssuerId, ascKeyId, ascP8Key, onOpenSettings }) {
  const { t } = useI18n();

  // Mode: 'translate' = user has content, translate it. 'generate' = AI generates from scratch.
  const [mode, setMode] = useState('translate');

  // Source language (for translate mode)
  const [sourceLang, setSourceLang] = useState('en-US');

  // Source fields
  const [sourceFields, setSourceFields] = useState({
    subtitle: '',
    keywords: '',
    promotional_text: '',
    description: '',
  });

  // App description for generate mode
  const [appDescription, setAppDescription] = useState('');

  // Target languages
  const [selectedLanguages, setSelectedLanguages] = useState([]);

  // Generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [results, setResults] = useState({}); // { langCode: { subtitle, keywords, promotional_text, description } }
  const [statuses, setStatuses] = useState({}); // { langCode: 'pending'|'generating'|'done'|'error' }
  const [errors, setErrors] = useState({});

  // Preview mode: user generates for one language first, then expands
  const [previewLang, setPreviewLang] = useState(null);
  const [previewResult, setPreviewResult] = useState(null);
  const [isPreviewGenerating, setIsPreviewGenerating] = useState(false);

  // Accordion state
  const [expandedCards, setExpandedCards] = useState(new Set());
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);

  // Fetch source from ASC
  const [sourceAscApps, setSourceAscApps] = useState([]);
  const [selectedSourceApp, setSelectedSourceApp] = useState('');
  const [loadingSourceApps, setLoadingSourceApps] = useState(false);
  const [fetchingSource, setFetchingSource] = useState(false);

  // App Store Connect push state
  const [ascApps, setAscApps] = useState([]);
  const [selectedApp, setSelectedApp] = useState('');
  const [loadingApps, setLoadingApps] = useState(false);
  const [isPushing, setIsPushing] = useState(false);
  const pushCancelRef = useRef(false);
  const [pushStatuses, setPushStatuses] = useState({}); // { langCode: 'pending'|'pushing'|'done'|'error' }
  const [pushErrors, setPushErrors] = useState({});
  const [pushLog, setPushLog] = useState('');

  const updateField = (field, value) => {
    setSourceFields((prev) => ({ ...prev, [field]: value }));
  };

  const toggleCard = (code) => {
    setExpandedCards((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const visibleCodes = useMemo(() => {
    return selectedLanguages.filter((code) => code !== previewLang || !previewResult || previewResult.error);
  }, [selectedLanguages, previewLang, previewResult]);

  const expandAll = () => {
    setExpandedCards(new Set(visibleCodes.filter((c) => statuses[c] === 'done')));
  };

  const collapseAll = () => {
    setExpandedCards(new Set());
  };

  const hasLimitExceeded = (result) => {
    if (!result) return false;
    return FIELDS.some((f) => (result[f.key] || '').length > f.max);
  };

  const buildPrompt = useCallback((langCode, langName, currentMode) => {
    let sourceText = '';
    if (currentMode === 'translate') {
      const srcLang = LANGUAGES.find((l) => l.code === sourceLang);
      sourceText = `Source language: ${srcLang?.name || sourceLang}\n\nSource content:\n- subtitle: ${sourceFields.subtitle}\n- keywords: ${sourceFields.keywords}\n- promotional_text: ${sourceFields.promotional_text}\n- description: ${sourceFields.description}`;
    } else {
      sourceText = `App description: ${appDescription}`;
    }

    return asoPrompt
      .replace(/\{\{LANGUAGE_NAME\}\}/g, langName)
      .replace(/\{\{LANGUAGE_CODE\}\}/g, langCode)
      .replace(/\{\{MODE\}\}/g, currentMode)
      .replace(/\{\{SOURCE_TEXT\}\}/g, sourceText);
  }, [asoPrompt, sourceFields, sourceLang, appDescription]);

  // Step 1: Generate preview for a single language
  const handlePreviewGenerate = async () => {
    if (!apiKey && !isViteDev) {
      onOpenSettings();
      return;
    }

    const targetLang = selectedLanguages[0];
    if (!targetLang) return;

    const lang = LANGUAGES.find((l) => l.code === targetLang);
    if (!lang) return;

    setWizardStep(3);
    setIsPreviewGenerating(true);
    setPreviewLang(targetLang);
    setPreviewResult(null);

    try {
      const prompt = buildPrompt(lang.code, lang.name, mode);
      const result = await generateASOText(apiKey, prompt, textModel);
      setPreviewResult(result);
    } catch (err) {
      setPreviewResult({ error: err.message });
    } finally {
      setIsPreviewGenerating(false);
    }
  };

  // Step 2: Use preview result as source, translate to all other languages
  const handleGenerateAll = useCallback(async () => {
    if (!apiKey && !isViteDev) {
      onOpenSettings();
      return;
    }

    // The target languages (excluding the already-previewed one)
    const targetCodes = selectedLanguages.filter((c) => c !== previewLang);
    if (targetCodes.length === 0) return;

    setWizardStep(3);
    setIsGenerating(true);

    // Initialize statuses
    const initStatuses = {};
    targetCodes.forEach((c) => { initStatuses[c] = 'pending'; });
    setStatuses(initStatuses);
    setResults((prev) => {
      // Keep preview result
      const next = {};
      if (previewLang && previewResult && !previewResult.error) {
        next[previewLang] = previewResult;
      }
      return next;
    });
    setErrors({});

    // Use the preview result as source for translation
    const sourceForTranslation = previewResult && !previewResult.error ? previewResult : sourceFields;
    const previewLangObj = LANGUAGES.find((l) => l.code === previewLang);

    const processLang = async (code) => {
      const lang = LANGUAGES.find((l) => l.code === code);
      if (!lang) return;

      setStatuses((prev) => ({ ...prev, [code]: 'generating' }));

      try {
        const sourceText = `Source language: ${previewLangObj?.name || sourceLang}\n\nSource content:\n- subtitle: ${sourceForTranslation.subtitle}\n- keywords: ${sourceForTranslation.keywords}\n- promotional_text: ${sourceForTranslation.promotional_text}\n- description: ${sourceForTranslation.description}`;

        const prompt = asoPrompt
          .replace(/\{\{LANGUAGE_NAME\}\}/g, lang.name)
          .replace(/\{\{LANGUAGE_CODE\}\}/g, lang.code)
          .replace(/\{\{MODE\}\}/g, 'translate')
          .replace(/\{\{SOURCE_TEXT\}\}/g, sourceText);

        const result = await generateASOText(apiKey, prompt, textModel);
        setResults((prev) => ({ ...prev, [code]: result }));
        setStatuses((prev) => ({ ...prev, [code]: 'done' }));
      } catch (err) {
        setErrors((prev) => ({ ...prev, [code]: err.message }));
        setStatuses((prev) => ({ ...prev, [code]: 'error' }));
      }
    };

    // Process in sliding window of 5 concurrent
    const CONCURRENCY = 5;
    const queue = [...targetCodes];
    const running = new Set();
    await new Promise((resolve) => {
      const next = () => {
        if (queue.length === 0 && running.size === 0) { resolve(); return; }
        while (running.size < CONCURRENCY && queue.length > 0) {
          const code = queue.shift();
          running.add(code);
          processLang(code).finally(() => { running.delete(code); next(); });
        }
      };
      next();
    });

    setIsGenerating(false);
  }, [apiKey, selectedLanguages, previewLang, previewResult, asoPrompt, textModel, sourceFields, sourceLang, onOpenSettings]);

  // Direct generate all (skip preview)
  const handleDirectGenerateAll = useCallback(async () => {
    if (!apiKey && !isViteDev) {
      onOpenSettings();
      return;
    }
    if (selectedLanguages.length === 0) return;

    setWizardStep(3);
    setIsGenerating(true);
    setPreviewLang(null);
    setPreviewResult(null);

    const initStatuses = {};
    selectedLanguages.forEach((c) => { initStatuses[c] = 'pending'; });
    setStatuses(initStatuses);
    setResults({});
    setErrors({});

    const processLang = async (code) => {
      const lang = LANGUAGES.find((l) => l.code === code);
      if (!lang) return;

      setStatuses((prev) => ({ ...prev, [code]: 'generating' }));

      try {
        const prompt = buildPrompt(lang.code, lang.name, mode);
        const result = await generateASOText(apiKey, prompt, textModel);
        setResults((prev) => ({ ...prev, [code]: result }));
        setStatuses((prev) => ({ ...prev, [code]: 'done' }));
      } catch (err) {
        setErrors((prev) => ({ ...prev, [code]: err.message }));
        setStatuses((prev) => ({ ...prev, [code]: 'error' }));
      }
    };

    // Process in sliding window of 5 concurrent
    const CONCURRENCY = 5;
    const queue = [...selectedLanguages];
    const running = new Set();
    await new Promise((resolve) => {
      const next = () => {
        if (queue.length === 0 && running.size === 0) { resolve(); return; }
        while (running.size < CONCURRENCY && queue.length > 0) {
          const code = queue.shift();
          running.add(code);
          processLang(code).finally(() => { running.delete(code); next(); });
        }
      };
      next();
    });

    setIsGenerating(false);
  }, [apiKey, selectedLanguages, mode, buildPrompt, textModel, onOpenSettings]);

  const handleRetry = useCallback(async (code) => {
    const lang = LANGUAGES.find((l) => l.code === code);
    if (!lang || (!apiKey && !isViteDev)) return;

    setStatuses((prev) => ({ ...prev, [code]: 'generating' }));
    setErrors((prev) => { const n = { ...prev }; delete n[code]; return n; });

    try {
      // If we have a preview result, use it as source for translate
      let prompt;
      if (previewResult && !previewResult.error) {
        const previewLangObj = LANGUAGES.find((l) => l.code === previewLang);
        const sourceText = `Source language: ${previewLangObj?.name || sourceLang}\n\nSource content:\n- subtitle: ${previewResult.subtitle}\n- keywords: ${previewResult.keywords}\n- promotional_text: ${previewResult.promotional_text}\n- description: ${previewResult.description}`;
        prompt = asoPrompt
          .replace(/\{\{LANGUAGE_NAME\}\}/g, lang.name)
          .replace(/\{\{LANGUAGE_CODE\}\}/g, lang.code)
          .replace(/\{\{MODE\}\}/g, 'translate')
          .replace(/\{\{SOURCE_TEXT\}\}/g, sourceText);
      } else {
        prompt = buildPrompt(lang.code, lang.name, mode);
      }

      const result = await generateASOText(apiKey, prompt, textModel);
      setResults((prev) => ({ ...prev, [code]: result }));
      setStatuses((prev) => ({ ...prev, [code]: 'done' }));
    } catch (err) {
      setErrors((prev) => ({ ...prev, [code]: err.message }));
      setStatuses((prev) => ({ ...prev, [code]: 'error' }));
    }
  }, [apiKey, previewResult, previewLang, sourceLang, asoPrompt, textModel, buildPrompt, mode]);

  const getAllResults = useCallback(() => {
    return { ...(previewLang && previewResult && !previewResult.error ? { [previewLang]: previewResult } : {}), ...results };
  }, [previewLang, previewResult, results]);

  const handleCopyAll = () => {
    const text = JSON.stringify(getAllResults(), null, 2);
    navigator.clipboard.writeText(text);
  };

  const handleExportJSON = () => {
    const data = JSON.stringify(getAllResults(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aso-texts.json';
    a.click();
    URL.revokeObjectURL(url);
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    const allResults = getAllResults();
    const rows = [['Language', 'Code', 'Subtitle', 'Keywords', 'Promotional Text', 'Description']];
    for (const [code, r] of Object.entries(allResults)) {
      const lang = LANGUAGES.find((l) => l.code === code);
      rows.push([
        lang?.name || code,
        code,
        r.subtitle || '',
        r.keywords || '',
        r.promotional_text || '',
        r.description || '',
      ]);
    }
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aso-texts.csv';
    a.click();
    URL.revokeObjectURL(url);
    setShowExportMenu(false);
  };

  const handleExportXLSX = () => {
    const allResults = getAllResults();
    const rows = [['Language', 'Code', 'Subtitle', 'Keywords', 'Promotional Text', 'Description']];
    for (const [code, r] of Object.entries(allResults)) {
      const lang = LANGUAGES.find((l) => l.code === code);
      rows.push([
        lang?.name || code,
        code,
        r.subtitle || '',
        r.keywords || '',
        r.promotional_text || '',
        r.description || '',
      ]);
    }
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 20 }, { wch: 8 }, { wch: 30 }, { wch: 50 }, { wch: 40 }, { wch: 80 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'ASO Texts');
    XLSX.writeFile(wb, 'aso-texts.xlsx');
    setShowExportMenu(false);
  };

  // --- App Store Connect Push ---
  // Load apps for source fetch
  const handleLoadSourceApps = async () => {
    if (!ascIssuerId || !ascKeyId || !ascP8Key) return;
    setLoadingSourceApps(true);
    try {
      const token = await generateToken(ascIssuerId, ascKeyId, ascP8Key);
      const apps = await fetchApps(token);
      setSourceAscApps(apps);
      if (apps.length > 0 && !selectedSourceApp) {
        setSelectedSourceApp(apps[0].id);
      }
    } catch (err) {
      console.error('Failed to load apps:', err);
    } finally {
      setLoadingSourceApps(false);
    }
  };

  // Fetch source texts from ASC for the selected app + source language
  const handleFetchSourceFromASC = async () => {
    if (!ascReady || !selectedSourceApp) return;
    setFetchingSource(true);
    try {
      const token = await generateToken(ascIssuerId, ascKeyId, ascP8Key);

      // Get app info for subtitle
      const appInfos = await fetchAppInfos(token, selectedSourceApp);
      let subtitle = '';
      if (appInfos.length > 0) {
        const appInfoLocs = await fetchAppInfoLocalizations(token, appInfos[0].id);
        const loc = appInfoLocs.find((l) => l.attributes.locale === sourceLang);
        if (loc) subtitle = loc.attributes.subtitle || '';
      }

      // Get version for description, keywords, promotionalText
      const version = await fetchEditableVersion(token, selectedSourceApp);
      let keywords = '';
      let promotional_text = '';
      let description = '';
      if (version) {
        const versionLocs = await fetchVersionLocalizations(token, version.id);
        const vLoc = versionLocs.find((l) => l.attributes.locale === sourceLang);
        if (vLoc) {
          keywords = vLoc.attributes.keywords || '';
          promotional_text = vLoc.attributes.promotionalText || '';
          description = vLoc.attributes.description || '';
        }
      }

      setSourceFields({ subtitle, keywords, promotional_text, description });
    } catch (err) {
      console.error('Failed to fetch source from ASC:', err);
    } finally {
      setFetchingSource(false);
    }
  };

  const handleLoadApps = async () => {
    if (!ascIssuerId || !ascKeyId || !ascP8Key) return;
    setLoadingApps(true);
    try {
      const token = await generateToken(ascIssuerId, ascKeyId, ascP8Key);
      const apps = await fetchApps(token);
      setAscApps(apps);
      if (apps.length > 0 && !selectedApp) {
        setSelectedApp(apps[0].id);
      }
    } catch (err) {
      setPushLog(err.message);
    } finally {
      setLoadingApps(false);
    }
  };

  const handleStopPush = () => {
    pushCancelRef.current = true;
  };

  const handlePushToASC = async (resumeMode = false) => {
    if (!ascIssuerId || !ascKeyId || !ascP8Key || !selectedApp) return;

    const allResults = getAllResults();
    let codesToPush;
    if (resumeMode) {
      // Only push languages that are pending or had errors
      codesToPush = Object.keys(allResults).filter((c) => {
        const s = pushStatuses[c];
        return s === 'pending' || s === 'error' || s === 'stopped' || !s;
      });
    } else {
      codesToPush = Object.keys(allResults);
    }
    if (codesToPush.length === 0) return;

    pushCancelRef.current = false;
    setIsPushing(true);
    if (!resumeMode) {
      setPushLog('');
      setPushErrors({});
    } else {
      setPushLog((prev) => prev + `\n🔄 ${t('asc.resuming')}\n`);
    }

    const initPushStatuses = {};
    codesToPush.forEach((c) => { initPushStatuses[c] = 'pending'; });
    setPushStatuses((prev) => resumeMode ? { ...prev, ...initPushStatuses } : initPushStatuses);

    try {
      const token = await generateToken(ascIssuerId, ascKeyId, ascP8Key);

      // Fetch app info and version data
      setPushLog((prev) => prev + t('asc.fetchingAppData') + '\n');
      const appInfos = await fetchAppInfos(token, selectedApp);
      if (appInfos.length === 0) {
        setPushLog((prev) => prev + '❌ ' + t('asc.noAppInfo') + '\n');
        setIsPushing(false);
        return;
      }
      const appInfoId = appInfos[0].id;

      const version = await fetchEditableVersion(token, selectedApp);
      if (!version) {
        setPushLog((prev) => prev + '❌ ' + t('asc.noEditableVersion') + '\n');
        setIsPushing(false);
        return;
      }
      const versionId = version.id;
      setPushLog((prev) => prev + `✅ Version: ${version.attributes?.versionString || versionId}\n`);

      // Fetch existing localizations
      const existingAppInfoLocs = await fetchAppInfoLocalizations(token, appInfoId);
      const existingVersionLocs = await fetchVersionLocalizations(token, versionId);
      setPushLog((prev) => prev + `✅ ${t('asc.existingLocales')}: ${existingVersionLocs.map((l) => l.attributes.locale).join(', ')}\n\n`);

      // Push each language
      for (const code of codesToPush) {
        if (pushCancelRef.current) {
          // Mark remaining as stopped
          const remaining = codesToPush.slice(codesToPush.indexOf(code));
          setPushStatuses((prev) => {
            const next = { ...prev };
            remaining.forEach((c) => { if (next[c] !== 'done') next[c] = 'stopped'; });
            return next;
          });
          setPushLog((prev) => prev + `\n⏹️ ${t('asc.pushStopped')}`);
          break;
        }

        const asoResult = allResults[code];
        const lang = LANGUAGES.find((l) => l.code === code);

        setPushStatuses((prev) => ({ ...prev, [code]: 'pushing' }));
        setPushLog((prev) => prev + `⏳ ${lang?.name || code} [${code}]...\n`);

        try {
          await pushLocalization(token, appInfoId, versionId, code, asoResult, existingAppInfoLocs, existingVersionLocs);
          setPushStatuses((prev) => ({ ...prev, [code]: 'done' }));
          setPushLog((prev) => prev + `✅ ${lang?.name || code} — ${t('asc.pushSuccess')}\n`);
        } catch (err) {
          setPushStatuses((prev) => ({ ...prev, [code]: 'error' }));
          setPushErrors((prev) => ({ ...prev, [code]: err.message }));
          setPushLog((prev) => prev + `❌ ${lang?.name || code} — ${err.message}\n`);
        }
      }

      if (!pushCancelRef.current) {
        setPushLog((prev) => prev + `\n✅ ${t('asc.pushComplete')}`);
      }
    } catch (err) {
      setPushLog((prev) => prev + `\n❌ ${err.message}`);
    } finally {
      setIsPushing(false);
    }
  };

  const ascReady = ascIssuerId && ascKeyId && ascP8Key;
  const pushDoneCount = Object.values(pushStatuses).filter((s) => s === 'done').length;
  const pushTotalCount = Object.keys(pushStatuses).length;
  const pushStoppedCount = Object.values(pushStatuses).filter((s) => s === 'stopped' || s === 'error').length;
  const hasPendingPush = pushStoppedCount > 0 && !isPushing;

  const hasSource = mode === 'translate'
    ? (sourceFields.subtitle || sourceFields.description)
    : appDescription.trim().length > 0;

  const doneCount = Object.values(statuses).filter((s) => s === 'done').length + (previewResult && !previewResult.error ? 1 : 0);
  const totalCount = selectedLanguages.length;

  const stepLabels = useMemo(
    () => [
      t('aso.wizard.stepSource'),
      t('aso.wizard.stepLang'),
      t('aso.wizard.stepReview'),
      t('aso.wizard.stepResults'),
    ],
    [t],
  );

  const showPostFlow = wizardStep >= 3;
  const progressIndex = wizardStep >= 3 ? 3 : wizardStep;

  const modeSummary = mode === 'translate' ? t('aso.modeTranslate') : t('aso.modeGenerate');
  const langSummary = t('wizard.summaryLang', { count: selectedLanguages.length });

  const showEmptyRight =
    wizardStep >= 3 &&
    Object.keys(statuses).length === 0 &&
    !(mode === 'generate' && previewResult) &&
    !isPreviewGenerating;

  const handleWizardNewRun = () => {
    setWizardStep(0);
  };

  return (
    <main className="main-content main-content--page main-content--tool-wizard">
      <div className="generator-wizard-workspace">
        <div
          className={`generator-wizard-flow${showPostFlow ? ' generator-wizard-flow--wide' : ''}${
            wizardStep === 0 ? ' generator-wizard-flow--upload' : ''
          }${wizardStep === 1 ? ' generator-wizard-flow--lang' : ''}${
            wizardStep === 2 ? ' generator-wizard-flow--review' : ''
          }`}
        >
          <WizardProgressBar steps={stepLabels} currentIndex={progressIndex} />

          {wizardStep > 0 && wizardStep < 3 && (
            <div className="wizard-summaries">
              <button
                type="button"
                className="wizard-summary-chip"
                onClick={() => !isGenerating && !isPreviewGenerating && setWizardStep(0)}
                disabled={isGenerating || isPreviewGenerating}
              >
                <span className="wizard-summary-chip-num">1</span>
                {modeSummary}
              </button>
              {wizardStep > 1 && (
                <button
                  type="button"
                  className="wizard-summary-chip"
                  onClick={() => !isGenerating && !isPreviewGenerating && setWizardStep(1)}
                  disabled={isGenerating || isPreviewGenerating}
                >
                  <span className="wizard-summary-chip-num">2</span>
                  {langSummary}
                </button>
              )}
            </div>
          )}

          {wizardStep === 0 && (
            <WizardStepCard title={t('aso.wizard.cardSourceTitle')} description={t('aso.wizard.cardSourceDesc')}>
              <div className="aso-wizard-source">
                <div className="aso-wizard-source-card">
                  <div className="aso-wizard-source-block">
                    <h3 className="aso-wizard-source-heading">
                      <IconTarget size={16} aria-hidden /> {t('aso.modeTitle')}
                    </h3>
                    <div className="aso-mode-toggle aso-wizard-mode-toggle">
                      <button
                        type="button"
                        className={`device-btn ${mode === 'translate' ? 'active' : ''}`}
                        onClick={() => { setMode('translate'); setPreviewResult(null); setPreviewLang(null); }}
                      >
                        <IconLanguages size={15} aria-hidden /> {t('aso.modeTranslate')}
                      </button>
                      <button
                        type="button"
                        className={`device-btn ${mode === 'generate' ? 'active' : ''}`}
                        onClick={() => { setMode('generate'); setPreviewResult(null); setPreviewLang(null); }}
                      >
                        <IconSparkles size={15} aria-hidden /> {t('aso.modeGenerate')}
                      </button>
                    </div>
                    <p className="hint aso-wizard-source-hint">{mode === 'translate' ? t('aso.modeTranslateHint') : t('aso.modeGenerateHint')}</p>
                  </div>

                  <div className="aso-wizard-source-divider" role="presentation" />

                  <div className="aso-wizard-source-block">
                    <h3 className="aso-wizard-source-heading">
                      <IconFileText size={16} aria-hidden /> {mode === 'translate' ? t('aso.sourceTitle') : t('aso.appDescTitle')}
                    </h3>

                    {mode === 'translate' ? (
                      <>
                        <div className="aso-source-lang aso-wizard-source-lang">
                          <label>{t('aso.sourceLang')}</label>
                          <select value={sourceLang} onChange={(e) => setSourceLang(e.target.value)} className="model-select">
                            {LANGUAGES.map((l) => (
                              <option key={l.code} value={l.code}>{l.name} [{l.code}]</option>
                            ))}
                          </select>
                        </div>

                        {ascReady && (
                          <div className="aso-fetch-asc aso-wizard-fetch-asc">
                            <div className="aso-fetch-asc-row">
                              <button
                                type="button"
                                className="aso-toggle-all-btn"
                                onClick={handleLoadSourceApps}
                                disabled={loadingSourceApps}
                              >
                                {loadingSourceApps ? (
                                  <IconLoader className="inline-spin ui-icon" size={14} aria-hidden />
                                ) : (
                                  <IconRefreshCw size={14} aria-hidden />
                                )}{' '}
                                {t('aso.fetchLoadApps')}
                              </button>
                              {sourceAscApps.length > 0 && (
                                <select
                                  value={selectedSourceApp}
                                  onChange={(e) => setSelectedSourceApp(e.target.value)}
                                  className="model-select"
                                >
                                  {sourceAscApps.map((app) => (
                                    <option key={app.id} value={app.id}>
                                      {app.name} ({app.bundleId})
                                    </option>
                                  ))}
                                </select>
                              )}
                              {sourceAscApps.length > 0 && (
                                <button
                                  type="button"
                                  className="aso-btn fetch-btn"
                                  onClick={handleFetchSourceFromASC}
                                  disabled={fetchingSource || !selectedSourceApp}
                                >
                                  {fetchingSource ? (
                                    <IconLoader className="inline-spin ui-icon" size={14} aria-hidden />
                                  ) : (
                                    <IconDownload size={14} aria-hidden />
                                  )}{' '}
                                  {t('aso.fetchFromASC')}
                                </button>
                              )}
                            </div>
                            <p className="hint aso-wizard-source-hint">{t('aso.fetchHint')}</p>
                          </div>
                        )}
                        <div className="aso-wizard-source-fields">
                          {FIELDS.map((f) => (
                            <div key={f.key} className={`aso-field aso-wizard-field ${f.key === 'description' ? 'aso-wizard-field--full' : ''}`}>
                              <div className="aso-field-header">
                                <label>{t(`aso.field.${f.key}`)}</label>
                                <span className={`char-count ${sourceFields[f.key].length > f.max ? 'over' : ''}`}>
                                  {sourceFields[f.key].length}/{f.max}
                                </span>
                              </div>
                              {f.type === 'textarea' ? (
                                <textarea
                                  value={sourceFields[f.key]}
                                  onChange={(e) => updateField(f.key, e.target.value)}
                                  rows={f.key === 'description' ? 7 : 3}
                                  placeholder={t(`aso.field.${f.key}Placeholder`)}
                                />
                              ) : (
                                <input
                                  type="text"
                                  value={sourceFields[f.key]}
                                  onChange={(e) => updateField(f.key, e.target.value)}
                                  placeholder={t(`aso.field.${f.key}Placeholder`)}
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="aso-field aso-wizard-field aso-wizard-field--full">
                        <div className="aso-field-header">
                          <label>{t('aso.appDescLabel')}</label>
                        </div>
                        <textarea
                          value={appDescription}
                          onChange={(e) => setAppDescription(e.target.value)}
                          rows={6}
                          placeholder={t('aso.appDescPlaceholder')}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="wizard-actions">
                <button type="button" className="wizard-btn wizard-btn--primary" disabled={!hasSource} onClick={() => setWizardStep(1)}>
                  {t('wizard.next')}
                </button>
              </div>
            </WizardStepCard>
          )}

          {wizardStep === 1 && (
            <WizardStepCard title={t('aso.wizard.cardLangTitle')} description={t('aso.wizard.cardLangDesc')} flush>
      <LanguageSelector
        compactWizard
        languages={LANGUAGES}
        selectedLanguages={selectedLanguages}
        onSelectionChange={setSelectedLanguages}
      />

              <div className="wizard-actions" style={{ padding: '0 18px 18px' }}>
                <button type="button" className="wizard-btn" onClick={() => setWizardStep(0)}>
                  {t('wizard.back')}
                </button>
                <button
                  type="button"
                  className="wizard-btn wizard-btn--primary"
                  disabled={selectedLanguages.length === 0}
                  onClick={() => setWizardStep(2)}
                >
                  {t('wizard.next')}
                </button>
              </div>
            </WizardStepCard>
          )}

          {wizardStep === 2 && (
            <WizardStepCard
              title={t('aso.wizard.cardReviewTitle')}
              description={t('aso.wizard.cardReviewDesc')}
              headerEnd={
                <button type="button" className="wizard-btn" onClick={() => setWizardStep(1)}>
                  {t('wizard.back')}
                </button>
              }
            >
              <div className="wizard-review aso-wizard-review">
                <div className="wizard-review-stats">
                  <div className="wizard-review-stat">
                    <span className="wizard-review-stat-icon" aria-hidden>
                      <IconTarget size={15} />
                    </span>
                    <span className="wizard-review-stat-text">
                      <span className="wizard-review-stat-label">{t('aso.modeTitle')}</span>
                      <span className="wizard-review-stat-value">{modeSummary}</span>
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

                {mode === 'generate' && previewResult && !previewResult.error ? (
                  <div className="wizard-review-cta wizard-review-cta--centered">
                    <p className="hint">{t('aso.wizard.previewReadyHint')}</p>
                    <button type="button" className="wizard-btn wizard-btn--primary wizard-review-primary-btn--narrow" onClick={() => setWizardStep(3)}>
                      {t('aso.wizard.openResults')}
                    </button>
                  </div>
                ) : (
                  <div className="aso-actions">
                    {mode === 'translate' ? (
                      <div className="aso-actions-row">
                        <button
                          className="aso-btn generate-all-btn"
                          onClick={handleDirectGenerateAll}
                          disabled={!hasSource || selectedLanguages.length === 0 || isGenerating}
                        >
                          {isGenerating ? (
                            <>
                              <IconLoader className="inline-spin ui-icon" size={16} aria-hidden /> {t('aso.generatingProgress', { done: doneCount, total: totalCount })}
                            </>
                          ) : (
                            t('aso.generateAllButton', { count: selectedLanguages.length })
                          )}
                        </button>
                      </div>
                    ) : (
                      <div className="aso-actions-row">
                        <button
                          className="aso-btn preview-btn"
                          onClick={handlePreviewGenerate}
                          disabled={!hasSource || selectedLanguages.length === 0 || isPreviewGenerating || isGenerating}
                        >
                          {isPreviewGenerating ? (
                            <>
                              <IconLoader className="inline-spin ui-icon" size={16} aria-hidden /> {t('aso.previewing')}
                            </>
                          ) : (
                            <>
                              <IconEye size={16} aria-hidden /> {t('aso.previewButton')}
                            </>
                          )}
                        </button>
                        <button
                          className="aso-btn generate-all-btn"
                          onClick={handleDirectGenerateAll}
                          disabled={!hasSource || selectedLanguages.length === 0 || isGenerating || isPreviewGenerating}
                        >
                          {isGenerating ? (
                            <>
                              <IconLoader className="inline-spin ui-icon" size={16} aria-hidden /> {t('aso.generating')}
                            </>
                          ) : (
                            t('aso.generateAllButton', { count: selectedLanguages.length })
                          )}
                        </button>
                      </div>
                    )}

                    {isViteDev && !apiKey && (
                      <p className="hint hint--inline">
                        <IconCode2 size={15} aria-hidden /> <span>{t('generate.devMockHint')}</span>
                      </p>
                    )}
                    {!apiKey && !isViteDev && (
                      <p className="warning-text warning--inline">
                        <IconAlertTriangle size={16} aria-hidden /> <span>{t('generate.warningApiKey')}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>
            </WizardStepCard>
          )}

          {showPostFlow && (
            <div
              className={`generator-wizard-post${
                isPreviewGenerating && Object.keys(statuses).length === 0 ? ' generator-wizard-post--loading' : ' generator-wizard-post--results'
              }`}
            >
              {isPreviewGenerating && Object.keys(statuses).length === 0 && (
                <div className="wizard-loading-banner">
                  <div className="wizard-loading-banner-head">
                    <h2 className="wizard-loading-banner-title">{t('aso.previewTitle')}</h2>
                    <p className="wizard-loading-banner-desc">{t('aso.emptyColumn')}</p>
                  </div>
                  <div className="wizard-loading-body">
                    <div className="wizard-loading-hero" aria-live="polite">
                      <IconLoader className="inline-spin ui-icon wizard-loading-icon" size={40} aria-hidden />
                      <p className="wizard-loading-primary">{t('aso.previewing')}</p>
                    </div>
                  </div>
                </div>
              )}

              <div className="wizard-results-toolbar">
                <button type="button" className="wizard-btn wizard-btn--ghost" onClick={handleWizardNewRun}>
                  {t('aso.wizard.newRun')}
                </button>
              </div>

              <div className="generator-wizard-results-body wizard-results-panel aso-wizard-results">
    <section className="generator-results aso-wizard-results-inner">
      {mode === 'generate' && previewResult && (
        <div className="aso-section">
          <h2 className="aso-heading-with-icon">
            <IconEye size={18} aria-hidden /> {t('aso.previewTitle')}
          </h2>
          {previewResult.error ? (
            <p className="error-text error-text--icon">
              <IconXCircle size={16} aria-hidden /> {previewResult.error}
            </p>
          ) : (
            <div className="aso-result-card preview-card">
              <div className="aso-result-header">
                <span className="result-lang">{LANGUAGES.find((l) => l.code === previewLang)?.name}</span>
                <span className="result-code">[{previewLang}]</span>
                <span className="status-indicator done">
                  <IconCheck size={14} aria-hidden />
                </span>
              </div>
              {FIELDS.map((f) => (
                <div key={f.key} className="aso-result-field">
                  <div className="aso-field-header">
                    <label>{t(`aso.field.${f.key}`)}</label>
                    <span className={`char-count ${(previewResult[f.key] || '').length > f.max ? 'over' : ''}`}>
                      {(previewResult[f.key] || '').length}/{f.max}
                    </span>
                  </div>
                  <div className="aso-result-text">{previewResult[f.key] || '—'}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'generate' && previewResult && !previewResult.error && (
        <div className="aso-actions aso-actions--approve">
          <div className="aso-actions-row">
            <button
              className="aso-btn generate-all-btn wizard-aso-approve-btn"
              onClick={handleGenerateAll}
              disabled={isGenerating || selectedLanguages.length <= 1}
            >
              {isGenerating ? (
                <>
                  <IconLoader className="inline-spin ui-icon" size={16} aria-hidden /> {t('aso.generatingProgress', { done: doneCount, total: totalCount })}
                </>
              ) : (
                t('aso.approveAndGenerate', { count: selectedLanguages.length - 1 })
              )}
            </button>
          </div>
        </div>
      )}

      {showEmptyRight && (
        <div className="generation-panel generation-panel--empty">
          <div className="section-header">
            <h2 className="section-heading-with-icon">
              <IconPalette size={20} aria-hidden /> {t('aso.resultsTitle')}
            </h2>
          </div>
          <p className="empty-results-hint">{t('aso.emptyColumn')}</p>
        </div>
      )}

      {Object.keys(statuses).length > 0 && (
        <div className="aso-section">
          <div className="section-header">
            <h2 className="section-heading-with-icon">
              <IconPalette size={20} aria-hidden /> {t('aso.resultsTitle')}
            </h2>
            <div className="section-header-right">
              <span className="count-badge">{doneCount}/{totalCount}</span>
              {doneCount > 0 && (
                <>
                  <button type="button" className="aso-toggle-all-btn" onClick={expandAll}>
                    <IconChevronDown size={14} aria-hidden /> {t('aso.expandAll')}
                  </button>
                  <button type="button" className="aso-toggle-all-btn" onClick={collapseAll}>
                    <IconChevronUp size={14} aria-hidden /> {t('aso.collapseAll')}
                  </button>
                  <div className="aso-export-wrapper">
                    <button type="button" className="download-all-btn" onClick={() => setShowExportMenu((p) => !p)}>
                      <IconDownload size={14} aria-hidden /> {t('aso.export')}
                    </button>
                    {showExportMenu && (
                      <div className="aso-export-menu">
                        <button type="button" onClick={handleExportJSON}>
                          <IconFileJson size={14} aria-hidden /> {t('aso.exportJson')}
                        </button>
                        <button type="button" onClick={handleExportCSV}>
                          <IconTable size={14} aria-hidden /> {t('aso.exportCsv')}
                        </button>
                        <button type="button" onClick={handleExportXLSX}>
                          <IconSheet size={14} aria-hidden /> {t('aso.exportXlsx')}
                        </button>
                        <button type="button" onClick={() => { handleCopyAll(); setShowExportMenu(false); }}>
                          <IconClipboard size={14} aria-hidden /> {t('aso.copyClipboard')}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="aso-results-list">
            {visibleCodes.map((code) => {
                const lang = LANGUAGES.find((l) => l.code === code);
                const status = statuses[code];
                const result = results[code];
                const error = errors[code];
                const isExpanded = expandedCards.has(code);
                const limitExceeded = status === 'done' && result && hasLimitExceeded(result);

                if (!status) return null;

                return (
                  <div key={code} className={`aso-result-card status-${status} ${limitExceeded ? 'limit-exceeded' : ''}`}>
                    <div
                      className={`aso-result-header ${status === 'done' ? 'clickable' : ''}`}
                      role={status === 'done' ? 'button' : undefined}
                      tabIndex={status === 'done' ? 0 : undefined}
                      aria-expanded={status === 'done' ? isExpanded : undefined}
                      onClick={() => status === 'done' && toggleCard(code)}
                      onKeyDown={(e) => {
                        if (status !== 'done') return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleCard(code);
                        }
                      }}
                    >
                      {status === 'done' && (
                        <span className={`accordion-chevron ${isExpanded ? 'open' : ''}`}>▶</span>
                      )}
                      <span className="result-lang">{lang?.name}</span>
                      <span className="result-code">[{code}]</span>
                      {limitExceeded && (
                        <span className="limit-warning">
                          <IconAlertTriangle size={14} aria-hidden /> {t('aso.limitExceeded')}
                        </span>
                      )}
                      <span className={`status-indicator ${status}`}>
                        {status === 'pending' && <IconLoader className="inline-spin ui-icon" size={14} aria-hidden />}
                        {status === 'generating' && <IconSettings2 size={14} aria-hidden />}
                        {status === 'done' && <IconCheck size={14} aria-hidden />}
                        {status === 'error' && <IconXCircle size={14} aria-hidden />}
                      </span>
                      {(status === 'error' || limitExceeded) && (
                        <button type="button" className="retry-lang-btn" onClick={(e) => { e.stopPropagation(); handleRetry(code); }}>
                          <IconRefreshCw size={14} aria-hidden /> {t('results.retry')}
                        </button>
                      )}
                      {status === 'done' && result && (
                        <button type="button" className="retry-lang-btn" onClick={(e) => {
                          e.stopPropagation();
                          navigator.clipboard.writeText(JSON.stringify(result, null, 2));
                        }} title={t('aso.copyClipboard')}
                        >
                          <IconClipboard size={16} aria-hidden />
                        </button>
                      )}
                    </div>

                    {status === 'done' && result && isExpanded && (
                      <div className="aso-result-fields">
                        {FIELDS.map((f) => (
                          <div key={f.key} className="aso-result-field">
                            <div className="aso-field-header">
                              <label>{t(`aso.field.${f.key}`)}</label>
                              <span className={`char-count ${(result[f.key] || '').length > f.max ? 'over' : ''}`}>
                                {(result[f.key] || '').length}/{f.max}
                              </span>
                            </div>
                            {f.type === 'textarea' ? (
                              <textarea
                                className="aso-result-editable"
                                value={result[f.key] || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setResults((prev) => ({
                                    ...prev,
                                    [code]: { ...prev[code], [f.key]: val },
                                  }));
                                }}
                                rows={6}
                              />
                            ) : (
                              <input
                                type="text"
                                className="aso-result-editable"
                                value={result[f.key] || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setResults((prev) => ({
                                    ...prev,
                                    [code]: { ...prev[code], [f.key]: val },
                                  }));
                                }}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {status === 'error' && error && (
                      <p className="error-text">{error}</p>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {doneCount > 0 && (
        <div className="aso-section asc-section">
          <h2 className="aso-heading-with-icon">
            <IconApple size={20} aria-hidden /> {t('asc.title')}
          </h2>
          <p className="hint">{t('asc.description')}</p>

          {(!ascIssuerId || !ascKeyId || !ascP8Key) && (
            <p className="warning-text warning--inline">
              <IconAlertTriangle size={16} aria-hidden /> <span>{t('asc.missingCredentials')}</span>
            </p>
          )}

          <div className="asc-config">
            <div className="asc-app-select">
              <div className="asc-app-row">
                <label>{t('asc.selectApp')}</label>
                <button
                  className="aso-toggle-all-btn"
                  onClick={handleLoadApps}
                  disabled={!ascReady || loadingApps}
                >
                  {loadingApps ? (
                    <IconLoader className="inline-spin ui-icon" size={16} aria-hidden />
                  ) : (
                    <IconRefreshCw size={16} aria-hidden />
                  )}{' '}
                  {t('asc.loadApps')}
                </button>
              </div>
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
          </div>

          <div className="asc-push-action">
            {isPushing ? (
              <button
                type="button"
                className="aso-btn stop-btn"
                onClick={handleStopPush}
              >
                <IconStopCircle size={16} aria-hidden /> {t('asc.stopPush')} ({pushDoneCount}/{pushTotalCount})
              </button>
            ) : hasPendingPush ? (
              <div className="asc-push-btn-group">
                <button
                  type="button"
                  className="aso-btn generate-all-btn"
                  onClick={() => handlePushToASC(true)}
                  disabled={!ascReady || !selectedApp}
                >
                  <IconRefreshCw size={16} aria-hidden /> {t('asc.resumePush', { count: pushStoppedCount })}
                </button>
                <button
                  type="button"
                  className="aso-btn generate-all-btn"
                  onClick={() => handlePushToASC(false)}
                  disabled={!ascReady || !selectedApp}
                >
                  <IconRefreshCw size={16} aria-hidden /> {t('asc.restartPush')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="aso-btn generate-all-btn"
                onClick={() => handlePushToASC(false)}
                disabled={!ascReady || !selectedApp || doneCount === 0}
              >
                <IconCloudUpload size={16} aria-hidden /> {t('asc.pushButton', { count: Object.keys(getAllResults()).length })}
              </button>
            )}
          </div>

          {pushLog && (
            <div className="asc-log">
              <pre>{pushLog}</pre>
            </div>
          )}
        </div>
      )}
    </section>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
