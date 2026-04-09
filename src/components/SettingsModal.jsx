import { useState, useEffect } from 'react';
import { fetchImageModels, fetchTextModels } from '../services/gemini';
import { isViteDev } from '../config/dev.js';
import { useI18n } from '../i18n/index.jsx';
import { IconPackage, IconImage, IconPaperclip, IconCheck, IconX, IconApple } from './icons.jsx';
import './SettingsModal.css';

const DEFAULT_PROMPT = `
You are an App Store screenshot localizer.

I'm providing {{SCREENSHOT_COUNT}} app screenshot(s).

Your task is to translate ALL visible text in these screenshots to {{LANGUAGE_NAME}} (locale: {{LANGUAGE_CODE}}).

This includes:
1. Marketing/promotional text overlaid on the screenshots
   (titles, subtitles, captions, call-to-actions)

2. ALL in-app UI text visible in the screenshots
   (buttons, labels, navigation items, tab bars, menus, alerts, placeholders, status text, etc.)

The original screenshots are typically in English.
You must translate EVERY piece of readable text — both the promotional overlay text AND the app interface text.

IMPORTANT RULES:
- Do NOT alter any visual elements, layers, or design.
- Only change the text. No resizing, repositioning, effects, or mockups.
- Do NOT change any visual elements, icons, images, or backgrounds.
- Return each translated screenshot as a separate image.
- The output images MUST have the EXACT same dimensions as the input images.
- Output image must have the exact same dimensions, resolution, and file format as the input.
- Translate naturally and idiomatically for the target locale, not word-for-word.
- Preserve text hierarchy (headings stay bold/large, body stays regular, etc.)
- Do NOT add any frames, shadows, reflections, or device mockups.
- Keep the image exactly as it was provided.

Generate the localized version(s) of these screenshot(s) in {{LANGUAGE_NAME}}.
`;

export { DEFAULT_PROMPT };

const DEFAULT_ASO_PROMPT = `
You are an expert App Store Optimization (ASO) specialist. Generate or translate App Store metadata for the following app.

Target language: {{LANGUAGE_NAME}} (locale: {{LANGUAGE_CODE}})
Mode: {{MODE}}

{{SOURCE_TEXT}}

RULES:
- subtitle: max 30 characters
- keywords: max 100 characters (comma-separated, no spaces after commas, no duplicates, no app name)
- promotional_text: max 170 characters
- description: max 4000 characters

IMPORTANT:
- If mode is "translate": translate the provided source text naturally and idiomatically. Do NOT transliterate. Adapt keywords for the local market.
- If mode is "generate": create compelling, keyword-rich ASO content from scratch based on the app description provided.
- Maximize keyword coverage and relevance for the target locale's App Store.
- Description should be well-structured with line breaks.
- Character limits MUST NOT be exceeded under any circumstances. If a direct translation or content would exceed the limit, you are free to rephrase, shorten, or use synonyms to convey the same meaning while staying within the character limit.
- Do NOT add emojis under any circumstances; retain only plain text.
- Return ONLY plain text, formatted for easy copy-paste.
`;

export { DEFAULT_ASO_PROMPT };

export default function SettingsModal({ isOpen, onClose, apiKey, prompt, model, textModel, asoPrompt, costPerImage, generationMode, sequentialMode, ascIssuerId, ascKeyId, ascP8Key, onSave }) {
  const { t } = useI18n();
  const [key, setKey] = useState(apiKey);
  const [customPrompt, setCustomPrompt] = useState(prompt);
  const [selectedModel, setSelectedModel] = useState(model);
  const [selectedTextModel, setSelectedTextModel] = useState(textModel);
  const [customAsoPrompt, setCustomAsoPrompt] = useState(asoPrompt);
  const [cost, setCost] = useState(costPerImage);
  const [mode, setMode] = useState(generationMode);
  const [sequential, setSequential] = useState(sequentialMode);
  const [issuerId, setIssuerId] = useState(ascIssuerId);
  const [keyIdVal, setKeyIdVal] = useState(ascKeyId);
  const [p8KeyVal, setP8KeyVal] = useState(ascP8Key);
  const [p8FileName, setP8FileName] = useState(ascP8Key ? 'AuthKey.p8' : '');
  const [models, setModels] = useState([]);
  const [textModels, setTextModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [loadingTextModels, setLoadingTextModels] = useState(false);
  const [modelError, setModelError] = useState('');
  const [textModelError, setTextModelError] = useState('');

  useEffect(() => {
    if (isOpen && (key || isViteDev)) {
      loadModels(key);
      loadTextModelsList(key);
    }
  }, [isOpen, key]);

  const loadModels = async (apiKeyToUse) => {
    setLoadingModels(true);
    setModelError('');
    try {
      const result = await fetchImageModels(apiKeyToUse);
      setModels(result);
      if (result.length > 0 && !result.find((m) => m.id === selectedModel)) {
        setSelectedModel(result[0].id);
      }
    } catch (err) {
      setModelError(err.message);
      setModels([]);
    } finally {
      setLoadingModels(false);
    }
  };

  const loadTextModelsList = async (apiKeyToUse) => {
    setLoadingTextModels(true);
    setTextModelError('');
    try {
      const result = await fetchTextModels(apiKeyToUse);
      setTextModels(result);
      if (result.length > 0 && !result.find((m) => m.id === selectedTextModel)) {
        setSelectedTextModel(result[0].id);
      }
    } catch (err) {
      setTextModelError(err.message);
      setTextModels([]);
    } finally {
      setLoadingTextModels(false);
    }
  };

  if (!isOpen) return null;

  const handleSave = () => {
    onSave(key, customPrompt, selectedModel, parseFloat(cost) || 0, mode, sequential, selectedTextModel, customAsoPrompt, issuerId, keyIdVal, p8KeyVal);
    onClose();
  };

  const handleP8Upload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setP8FileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setP8KeyVal(ev.target.result);
    };
    reader.readAsText(file);
  };

  const handleResetPrompt = () => {
    setCustomPrompt(DEFAULT_PROMPT);
  };

  const handleResetAsoPrompt = () => {
    setCustomAsoPrompt(DEFAULT_ASO_PROMPT);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t('settings.title')}</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <label htmlFor="apiKey">{t('settings.apiKey')}</label>
          <input
            id="apiKey"
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={t('settings.apiKeyPlaceholder')}
          />
          <p className="hint">
            {t('settings.apiKeyHint', { link: '' })}{' '}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
              Google AI Studio
            </a>
          </p>

          <div className="model-section">
            <div className="model-label-row">
              <label>{t('settings.model')}</label>
              <button
                className="btn-reset"
                onClick={() => loadModels(key)}
                disabled={(!key && !isViteDev) || loadingModels}
              >
                {loadingModels ? t('settings.loadingModels') : t('settings.refreshModels')}
              </button>
            </div>
            {models.length > 0 ? (
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="model-select"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            ) : (
              <p className="hint">
                {modelError
                  ? t('settings.modelError', { error: modelError })
                  : key || isViteDev
                    ? t('settings.modelHintRefresh')
                    : t('settings.modelHintApiKey')}
              </p>
            )}
          </div>

          <div className="model-section">
            <div className="model-label-row">
              <label>{t('settings.textModel')}</label>
              <button
                className="btn-reset"
                onClick={() => loadTextModelsList(key)}
                disabled={(!key && !isViteDev) || loadingTextModels}
              >
                {loadingTextModels ? t('settings.loadingModels') : t('settings.refreshModels')}
              </button>
            </div>
            {textModels.length > 0 ? (
              <select
                value={selectedTextModel}
                onChange={(e) => setSelectedTextModel(e.target.value)}
                className="model-select"
              >
                {textModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            ) : (
              <p className="hint">
                {textModelError
                  ? t('settings.modelError', { error: textModelError })
                  : key || isViteDev
                    ? t('settings.modelHintRefresh')
                    : t('settings.modelHintApiKey')}
              </p>
            )}
          </div>

          <div className="prompt-section">
            <div className="prompt-label-row">
              <label htmlFor="costPerImage">{t('settings.costPerImage')}</label>
              <span className="hint" style={{ marginBottom: 0 }}>{t('settings.costHint')}</span>
            </div>
            <input
              id="costPerImage"
              type="number"
              step="0.001"
              min="0"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
            <p className="hint">{t('settings.costPricing')}</p>
          </div>

          <div className="prompt-section">
            <label>{t('settings.generationMode')}</label>
            <div className="mode-toggle">
              <button
                type="button"
                className={`mode-btn ${mode === 'batch' ? 'active' : ''}`}
                onClick={() => setMode('batch')}
              >
                <IconPackage size={16} aria-hidden /> {t('settings.batchMode')}
              </button>
              <button
                type="button"
                className={`mode-btn ${mode === 'single' ? 'active' : ''}`}
                onClick={() => setMode('single')}
              >
                <IconImage size={16} aria-hidden /> {t('settings.singleMode')}
              </button>
            </div>
            <p className="hint">
              {mode === 'batch'
                ? t('settings.batchHint')
                : t('settings.singleHint')}
            </p>
          </div>

          <div className="prompt-section">
            <label className="checkbox-label">
              <input
                type="checkbox"
                className="ui-checkbox"
                checked={sequential}
                onChange={(e) => setSequential(e.target.checked)}
              />
              {t('settings.sequentialMode')}
            </label>
            <p className="hint">{t('settings.sequentialHint')}</p>
          </div>

          <div className="prompt-section">
            <div className="prompt-label-row">
              <label htmlFor="customPrompt">{t('settings.prompt')}</label>
              <button className="btn-reset" onClick={handleResetPrompt}>{t('settings.resetPrompt')}</button>
            </div>
            <textarea
              id="customPrompt"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              rows={10}
              placeholder={t('settings.promptPlaceholder')}
            />
            <p className="hint">
              {t('settings.promptHint')} <code>{`{{LANGUAGE_NAME}}`}</code>, <code>{`{{LANGUAGE_CODE}}`}</code>, <code>{`{{SCREENSHOT_COUNT}}`}</code>
            </p>
          </div>

          <div className="prompt-section">
            <div className="prompt-label-row">
              <label htmlFor="asoPrompt">{t('settings.asoPrompt')}</label>
              <button className="btn-reset" onClick={handleResetAsoPrompt}>{t('settings.resetPrompt')}</button>
            </div>
            <textarea
              id="asoPrompt"
              value={customAsoPrompt}
              onChange={(e) => setCustomAsoPrompt(e.target.value)}
              rows={8}
              placeholder={t('settings.asoPromptPlaceholder')}
            />
            <p className="hint">
              {t('settings.promptHint')} <code>{`{{LANGUAGE_NAME}}`}</code>, <code>{`{{LANGUAGE_CODE}}`}</code>, <code>{`{{MODE}}`}</code>, <code>{`{{SOURCE_TEXT}}`}</code>
            </p>
          </div>

          <div className="prompt-section">
            <h3 className="modal-subsection-title modal-subsection-title--icon">
              <IconApple size={18} aria-hidden /> {t('settings.ascTitle')}
            </h3>
            <p className="hint">{t('settings.ascHint')}</p>
            <label htmlFor="ascIssuerId">{t('settings.ascIssuerId')}</label>
            <input
              id="ascIssuerId"
              type="text"
              value={issuerId}
              onChange={(e) => setIssuerId(e.target.value)}
              placeholder={t('settings.ascIssuerIdPlaceholder')}
            />
            <label htmlFor="ascKeyId" style={{ marginTop: 10, display: 'block' }}>{t('settings.ascKeyId')}</label>
            <input
              id="ascKeyId"
              type="text"
              value={keyIdVal}
              onChange={(e) => setKeyIdVal(e.target.value)}
              placeholder={t('settings.ascKeyIdPlaceholder')}
            />
            <div style={{ marginTop: 12 }}>
              <label>{t('asc.p8File')}</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
                <label className="btn-reset" htmlFor="settingsP8File" style={{ cursor: 'pointer' }}>
                  <IconPaperclip size={14} aria-hidden /> {p8FileName || t('asc.selectP8')}
                </label>
                <input
                  id="settingsP8File"
                  type="file"
                  accept=".p8,.pem"
                  onChange={handleP8Upload}
                  style={{ display: 'none' }}
                />
                {p8KeyVal && (
                  <span className="p8-upload-ok" aria-hidden>
                    <IconCheck size={16} />
                  </span>
                )}
                {p8KeyVal && (
                  <button className="btn-reset" type="button" onClick={() => { setP8KeyVal(''); setP8FileName(''); }}>
                    <IconX size={14} aria-hidden /> {t('settings.ascRemoveP8')}
                  </button>
                )}
              </div>
              <p className="hint">{t('settings.ascP8Hint')}</p>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn-cancel" onClick={onClose}>{t('settings.cancel')}</button>
          <button className="btn-save" onClick={handleSave}>{t('settings.save')}</button>
        </div>
      </div>
    </div>
  );
}
