import { useState, useCallback, useEffect } from 'react';
import Header from './components/Header';
import SettingsModal, { DEFAULT_PROMPT } from './components/SettingsModal';
import GenerationPanel from './components/GenerationPanel';
import ScreenshotResizer from './components/ScreenshotResizer';
import ASOGenerator from './components/ASOGenerator';
import LandingPage from './components/LandingPage';
import GeneratorWizard from './components/wizard/GeneratorWizard.jsx';
import { LANGUAGES } from './data/languages';
import { generateSingleScreenshot, generateBatchScreenshots, DEFAULT_MODEL, DEFAULT_TEXT_MODEL } from './services/gemini';
import { useI18n } from './i18n/index.jsx';
import { DEFAULT_ASO_PROMPT } from './components/SettingsModal';
import { isViteDev } from './config/dev.js';
import './App.css';

const PAGE_PATH = {
  generator: '/generator',
  resizer: '/resizer',
  aso: '/aso',
};

const PATH_TO_PAGE = Object.fromEntries(
  Object.entries(PAGE_PATH).map(([page, path]) => [path, page])
);

function pathToPage(pathname) {
  const p = (pathname || '/').replace(/\/$/, '') || '/';
  return PATH_TO_PAGE[p] ?? 'home';
}

function pageToPath(page) {
  return PAGE_PATH[page] ?? '/';
}

export default function App() {
  const { t } = useI18n();
  const [activePage, setActivePage] = useState(() => pathToPage(window?.location?.pathname));

  const navigateTo = useCallback((page) => {
    setActivePage(page);
    const path = pageToPath(page);
    if (window.location.pathname !== path) {
      window.history.pushState({ page }, '', path);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => setActivePage(pathToPage(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
  const [prompt, setPrompt] = useState(() => localStorage.getItem('gemini_prompt') || DEFAULT_PROMPT);
  const [model, setModel] = useState(() => localStorage.getItem('gemini_model') || DEFAULT_MODEL);
  const [costPerImage, setCostPerImage] = useState(() => {
    const saved = localStorage.getItem('gemini_cost_per_image');
    return saved ? parseFloat(saved) : 0.046;
  });
  const [generationMode, setGenerationMode] = useState(() => localStorage.getItem('gemini_generation_mode') || 'batch');
  const [sequentialMode, setSequentialMode] = useState(() => localStorage.getItem('gemini_sequential_mode') === 'true');
  const [textModel, setTextModel] = useState(() => localStorage.getItem('gemini_text_model') || DEFAULT_TEXT_MODEL);
  const [asoPrompt, setAsoPrompt] = useState(() => localStorage.getItem('gemini_aso_prompt') || DEFAULT_ASO_PROMPT);
  const [ascIssuerId, setAscIssuerId] = useState(() => localStorage.getItem('asc_issuer_id') || '');
  const [ascKeyId, setAscKeyId] = useState(() => localStorage.getItem('asc_key_id') || '');
  const [ascP8Key, setAscP8Key] = useState(() => localStorage.getItem('asc_p8_key') || '');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [screenshots, setScreenshots] = useState([]);
  const [selectedLanguages, setSelectedLanguages] = useState(LANGUAGES.map((l) => l.code));
  const [isGenerating, setIsGenerating] = useState(false);
  const [statuses, setStatuses] = useState({});
  const [results, setResults] = useState({});
  const [imageStatuses, setImageStatuses] = useState({});
  const [imageTimes, setImageTimes] = useState({});

  const computeLangStatus = (imgStatusArr) => {
    const doneCount = imgStatusArr.filter((s) => s === 'done').length;
    const errorCount = imgStatusArr.filter((s) => s === 'error').length;
    const total = imgStatusArr.length;
    if (doneCount + errorCount < total) return 'generating';
    if (errorCount === total) return 'error';
    if (errorCount > 0) return 'partial';
    return 'done';
  };

  const handleSaveSettings = (key, customPrompt, selectedModel, cost, mode, sequential, selectedTextModel, customAsoPrompt, issuerId, keyId, p8Key) => {
    setApiKey(key);
    setPrompt(customPrompt);
    setModel(selectedModel);
    setCostPerImage(cost);
    setGenerationMode(mode);
    setSequentialMode(sequential);
    setTextModel(selectedTextModel);
    setAsoPrompt(customAsoPrompt);
    setAscIssuerId(issuerId || '');
    setAscKeyId(keyId || '');
    setAscP8Key(p8Key || '');
    localStorage.setItem('gemini_api_key', key);
    localStorage.setItem('gemini_prompt', customPrompt);
    localStorage.setItem('gemini_model', selectedModel);
    localStorage.setItem('gemini_cost_per_image', String(cost));
    localStorage.setItem('gemini_generation_mode', mode);
    localStorage.setItem('gemini_sequential_mode', String(sequential));
    localStorage.setItem('gemini_text_model', selectedTextModel);
    localStorage.setItem('gemini_aso_prompt', customAsoPrompt);
    localStorage.setItem('asc_issuer_id', issuerId || '');
    localStorage.setItem('asc_key_id', keyId || '');
    localStorage.setItem('asc_p8_key', p8Key || '');
  };

  const estimatedCost = selectedLanguages.length * screenshots.length * costPerImage;
  const spentCost = Object.values(imageStatuses).reduce((sum, arr) => {
    return sum + (arr || []).filter((s) => s === 'done').length * costPerImage;
  }, 0);

  const handleGenerate = useCallback(async () => {
    if (!apiKey && !isViteDev) {
      setSettingsOpen(true);
      return;
    }
    if (screenshots.length === 0) return;
    if (selectedLanguages.length === 0) return;

    setIsGenerating(true);
    setResults({});
    setImageStatuses({});
    setImageTimes({});

    const initialStatuses = {};
    const initialImageStatuses = {};
    const initialImageTimes = {};
    selectedLanguages.forEach((code) => {
      initialStatuses[code] = 'pending';
      initialImageStatuses[code] = screenshots.map(() => 'pending');
      initialImageTimes[code] = screenshots.map(() => ({ start: null, end: null }));
    });
    setStatuses(initialStatuses);
    setImageStatuses(initialImageStatuses);
    setImageTimes(initialImageTimes);

    const selectedLangs = LANGUAGES.filter((l) => selectedLanguages.includes(l.code));
    const CONCURRENCY = sequentialMode ? 1 : 3;

    if (generationMode === 'single') {
      const tasks = [];
      for (const lang of selectedLangs) {
        for (let i = 0; i < screenshots.length; i++) {
          tasks.push({ lang, imageIndex: i });
        }
      }

      let taskIndex = 0;
      const MAX_RETRIES = 3;
      const processNext = async () => {
        while (taskIndex < tasks.length) {
          const currentTaskIndex = taskIndex++;
          const { lang, imageIndex } = tasks[currentTaskIndex];

          setStatuses((prev) => prev[lang.code] === 'pending' ? { ...prev, [lang.code]: 'generating' } : prev);

          let succeeded = false;
          for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
            setImageStatuses((prev) => {
              const arr = [...(prev[lang.code] || [])];
              arr[imageIndex] = 'generating';
              return { ...prev, [lang.code]: arr };
            });

            const startTime = Date.now();
            setImageTimes((prev) => {
              const arr = [...(prev[lang.code] || [])];
              arr[imageIndex] = { start: startTime, end: null };
              return { ...prev, [lang.code]: arr };
            });

            try {
              const image = await generateSingleScreenshot(apiKey, screenshots[imageIndex], lang, prompt, model, imageIndex, screenshots.length);
              const endTime = Date.now();

              setImageTimes((prev) => {
                const arr = [...(prev[lang.code] || [])];
                arr[imageIndex] = { start: startTime, end: endTime };
                return { ...prev, [lang.code]: arr };
              });

              if (image && image.data) {
                setResults((prev) => {
                  const arr = [...(prev[lang.code] || new Array(screenshots.length).fill(null))];
                  arr[imageIndex] = image;
                  return { ...prev, [lang.code]: arr };
                });

                setImageStatuses((prev) => {
                  const arr = [...(prev[lang.code] || [])];
                  arr[imageIndex] = 'done';
                  const langStatus = computeLangStatus(arr);
                  setStatuses((sPrev) => ({ ...sPrev, [lang.code]: langStatus }));
                  return { ...prev, [lang.code]: arr };
                });
                succeeded = true;
                break;
              }
            } catch {
            }
          }

          if (!succeeded) {
            const endTime = Date.now();

            setImageTimes((prev) => {
              const arr = [...(prev[lang.code] || [])];
              arr[imageIndex] = { ...arr[imageIndex], end: endTime };
              return { ...prev, [lang.code]: arr };
            });

            setResults((prev) => {
              const arr = [...(prev[lang.code] || new Array(screenshots.length).fill(null))];
              arr[imageIndex] = { error: 'Failed after 3 retries' };
              return { ...prev, [lang.code]: arr };
            });

            setImageStatuses((prev) => {
              const arr = [...(prev[lang.code] || [])];
              arr[imageIndex] = 'error';
              const langStatus = computeLangStatus(arr);
              setStatuses((sPrev) => ({ ...sPrev, [lang.code]: langStatus }));
              return { ...prev, [lang.code]: arr };
            });
          }
        }
      };

      const workers = Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, () => processNext());
      await Promise.all(workers);
    } else {
      const MAX_RETRIES = 3;
      let langIndex = 0;
      const processNext = async () => {
        while (langIndex < selectedLangs.length) {
          const currentIndex = langIndex++;
          const lang = selectedLangs[currentIndex];

          setStatuses((prev) => ({ ...prev, [lang.code]: 'generating' }));

          setImageStatuses((prev) => ({
            ...prev,
            [lang.code]: screenshots.map(() => 'generating'),
          }));

          const startTime = Date.now();
          setImageTimes((prev) => ({
            ...prev,
            [lang.code]: screenshots.map(() => ({ start: startTime, end: null })),
          }));

          try {
            const images = await generateBatchScreenshots(apiKey, screenshots, lang, prompt, model);
            const endTime = Date.now();

            setImageTimes((prev) => ({
              ...prev,
              [lang.code]: screenshots.map(() => ({ start: startTime, end: endTime })),
            }));

            const resultArr = screenshots.map((_, i) => images[i] || null);
            setResults((prev) => ({ ...prev, [lang.code]: resultArr }));

            const imgStatusArr = resultArr.map((img) => (img && img.data) ? 'done' : 'error');
            setImageStatuses((prev) => ({ ...prev, [lang.code]: imgStatusArr }));
            setStatuses((prev) => ({ ...prev, [lang.code]: computeLangStatus(imgStatusArr) }));

            const failedIndices = imgStatusArr.map((s, i) => s === 'error' ? i : -1).filter((i) => i !== -1);
            for (const idx of failedIndices) {
              let retryOk = false;
              for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
                setImageStatuses((prev) => {
                  const arr = [...(prev[lang.code] || [])];
                  arr[idx] = 'generating';
                  return { ...prev, [lang.code]: arr };
                });
                const retryStart = Date.now();
                setImageTimes((prev) => {
                  const arr = [...(prev[lang.code] || [])];
                  arr[idx] = { start: retryStart, end: null };
                  return { ...prev, [lang.code]: arr };
                });
                try {
                  const retryImg = await generateSingleScreenshot(apiKey, screenshots[idx], lang, prompt, model, idx, screenshots.length);
                  const retryEnd = Date.now();
                  setImageTimes((prev) => {
                    const arr = [...(prev[lang.code] || [])];
                    arr[idx] = { start: retryStart, end: retryEnd };
                    return { ...prev, [lang.code]: arr };
                  });
                  if (retryImg && retryImg.data) {
                    setResults((prev) => {
                      const arr = [...(prev[lang.code] || [])];
                      arr[idx] = retryImg;
                      return { ...prev, [lang.code]: arr };
                    });
                    setImageStatuses((prev) => {
                      const arr = [...(prev[lang.code] || [])];
                      arr[idx] = 'done';
                      setStatuses((sPrev) => ({ ...sPrev, [lang.code]: computeLangStatus(arr) }));
                      return { ...prev, [lang.code]: arr };
                    });
                    retryOk = true;
                    break;
                  }
                } catch {
                }
              }
              if (!retryOk) {
                setImageStatuses((prev) => {
                  const arr = [...(prev[lang.code] || [])];
                  arr[idx] = 'error';
                  setStatuses((sPrev) => ({ ...sPrev, [lang.code]: computeLangStatus(arr) }));
                  return { ...prev, [lang.code]: arr };
                });
              }
            }
          } catch (err) {
            const endTime = Date.now();

            setImageTimes((prev) => ({
              ...prev,
              [lang.code]: screenshots.map(() => ({ start: startTime, end: endTime })),
            }));

            setResults((prev) => ({
              ...prev,
              [lang.code]: screenshots.map(() => ({ error: err.message })),
            }));

            setImageStatuses((prev) => ({
              ...prev,
              [lang.code]: screenshots.map(() => 'error'),
            }));

            setStatuses((prev) => ({ ...prev, [lang.code]: 'error' }));

            for (const idx of screenshots.map((_, i) => i)) {
              let retryOk = false;
              for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
                setImageStatuses((prev) => {
                  const arr = [...(prev[lang.code] || [])];
                  arr[idx] = 'generating';
                  return { ...prev, [lang.code]: arr };
                });
                const retryStart = Date.now();
                setImageTimes((prev) => {
                  const arr = [...(prev[lang.code] || [])];
                  arr[idx] = { start: retryStart, end: null };
                  return { ...prev, [lang.code]: arr };
                });
                try {
                  const retryImg = await generateSingleScreenshot(apiKey, screenshots[idx], lang, prompt, model, idx, screenshots.length);
                  const retryEnd = Date.now();
                  setImageTimes((prev) => {
                    const arr = [...(prev[lang.code] || [])];
                    arr[idx] = { start: retryStart, end: retryEnd };
                    return { ...prev, [lang.code]: arr };
                  });
                  if (retryImg && retryImg.data) {
                    setResults((prev) => {
                      const arr = [...(prev[lang.code] || [])];
                      arr[idx] = retryImg;
                      return { ...prev, [lang.code]: arr };
                    });
                    setImageStatuses((prev) => {
                      const arr = [...(prev[lang.code] || [])];
                      arr[idx] = 'done';
                      setStatuses((sPrev) => ({ ...sPrev, [lang.code]: computeLangStatus(arr) }));
                      return { ...prev, [lang.code]: arr };
                    });
                    retryOk = true;
                    break;
                  }
                } catch {
                }
              }
              if (!retryOk) {
                setImageStatuses((prev) => {
                  const arr = [...(prev[lang.code] || [])];
                  arr[idx] = 'error';
                  setStatuses((sPrev) => ({ ...sPrev, [lang.code]: computeLangStatus(arr) }));
                  return { ...prev, [lang.code]: arr };
                });
              }
            }
          }
        }
      };

      const workers = Array.from({ length: Math.min(CONCURRENCY, selectedLangs.length) }, () => processNext());
      await Promise.all(workers);
    }

    setIsGenerating(false);
  }, [apiKey, screenshots, selectedLanguages, prompt, model, generationMode, sequentialMode]);

  const handleRetryImage = useCallback(async (langCode, imageIndex) => {
    const lang = LANGUAGES.find((l) => l.code === langCode);
    if (!lang || (!apiKey && !isViteDev)) return;

    setStatuses((prev) => ({ ...prev, [langCode]: 'generating' }));
    setImageStatuses((prev) => {
      const arr = [...(prev[langCode] || [])];
      arr[imageIndex] = 'generating';
      return { ...prev, [langCode]: arr };
    });

    const startTime = Date.now();
    setImageTimes((prev) => {
      const arr = [...(prev[langCode] || [])];
      arr[imageIndex] = { start: startTime, end: null };
      return { ...prev, [langCode]: arr };
    });

    try {
      const image = await generateSingleScreenshot(apiKey, screenshots[imageIndex], lang, prompt, model, imageIndex, screenshots.length);
      const endTime = Date.now();

      setImageTimes((prev) => {
        const arr = [...(prev[langCode] || [])];
        arr[imageIndex] = { start: startTime, end: endTime };
        return { ...prev, [langCode]: arr };
      });

      setResults((prev) => {
        const arr = [...(prev[langCode] || new Array(screenshots.length).fill(null))];
        arr[imageIndex] = image;
        return { ...prev, [langCode]: arr };
      });

      setImageStatuses((prev) => {
        const arr = [...(prev[langCode] || [])];
        arr[imageIndex] = image ? 'done' : 'error';
        setStatuses((sPrev) => ({ ...sPrev, [langCode]: computeLangStatus(arr) }));
        return { ...prev, [langCode]: arr };
      });
    } catch {
      const endTime = Date.now();

      setImageTimes((prev) => {
        const arr = [...(prev[langCode] || [])];
        arr[imageIndex] = { start: startTime, end: endTime };
        return { ...prev, [langCode]: arr };
      });

      setImageStatuses((prev) => {
        const arr = [...(prev[langCode] || [])];
        arr[imageIndex] = 'error';
        setStatuses((sPrev) => ({ ...sPrev, [langCode]: computeLangStatus(arr) }));
        return { ...prev, [langCode]: arr };
      });
    }
  }, [apiKey, screenshots, prompt, model]);

  const handleRetryLang = useCallback(async (langCode) => {
    const lang = LANGUAGES.find((l) => l.code === langCode);
    if (!lang || (!apiKey && !isViteDev)) return;

    const currentImgStatuses = imageStatuses[langCode] || [];
    const failedIndices = currentImgStatuses.map((s, i) => s === 'error' ? i : -1).filter((i) => i !== -1);
    if (failedIndices.length === 0) return;

    setStatuses((prev) => ({ ...prev, [langCode]: 'generating' }));

    if (generationMode === 'batch' && failedIndices.length === screenshots.length) {
      setImageStatuses((prev) => ({
        ...prev,
        [langCode]: screenshots.map(() => 'generating'),
      }));

      const startTime = Date.now();
      setImageTimes((prev) => ({
        ...prev,
        [langCode]: screenshots.map(() => ({ start: startTime, end: null })),
      }));

      try {
        const images = await generateBatchScreenshots(apiKey, screenshots, lang, prompt, model);
        const endTime = Date.now();

        setImageTimes((prev) => ({
          ...prev,
          [langCode]: screenshots.map(() => ({ start: startTime, end: endTime })),
        }));

        const resultArr = screenshots.map((_, i) => images[i] || null);
        setResults((prev) => ({ ...prev, [langCode]: resultArr }));

        const imgStatusArr = resultArr.map((img) => (img && img.data) ? 'done' : 'error');
        setImageStatuses((prev) => ({ ...prev, [langCode]: imgStatusArr }));
        setStatuses((prev) => ({ ...prev, [langCode]: computeLangStatus(imgStatusArr) }));
      } catch {
        const endTime = Date.now();

        setImageTimes((prev) => ({
          ...prev,
          [langCode]: screenshots.map(() => ({ start: startTime, end: endTime })),
        }));

        setImageStatuses((prev) => ({
          ...prev,
          [langCode]: screenshots.map(() => 'error'),
        }));
        setStatuses((prev) => ({ ...prev, [langCode]: 'error' }));
      }
    } else {
      const retryPromises = failedIndices.map((idx) => handleRetryImage(langCode, idx));
      await Promise.all(retryPromises);
    }
  }, [apiKey, screenshots, prompt, model, generationMode, imageStatuses, handleRetryImage]);

  return (
    <div className="app">
      <Header
        activePage={activePage}
        onLogoClick={() => navigateTo('home')}
        onSettingsClick={() => setSettingsOpen(true)}
        hasApiKey={!!apiKey || isViteDev}
        onDiscoverTools={activePage !== 'home' ? () => navigateTo('home') : undefined}
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        apiKey={apiKey}
        prompt={prompt}
        model={model}
        textModel={textModel}
        asoPrompt={asoPrompt}
        costPerImage={costPerImage}
        generationMode={generationMode}
        sequentialMode={sequentialMode}
        ascIssuerId={ascIssuerId}
        ascKeyId={ascKeyId}
        ascP8Key={ascP8Key}
        onSave={handleSaveSettings}
      />

      {activePage === 'home' ? (
        <LandingPage onSelect={navigateTo} />
      ) : activePage === 'generator' ? (
      <main className="main-content main-content--generator">
        <GeneratorWizard
          languages={LANGUAGES}
          screenshots={screenshots}
          onScreenshotsChange={setScreenshots}
          selectedLanguages={selectedLanguages}
          onSelectionChange={setSelectedLanguages}
          estimatedCost={estimatedCost}
          costPerImage={costPerImage}
          onGenerate={handleGenerate}
          isGenerating={isGenerating}
          spentCost={spentCost}
          isViteDev={isViteDev}
          hasApiKey={!!apiKey || isViteDev}
          resultsSlot={(
            <GenerationPanel
              results={results}
              statuses={statuses}
              imageStatuses={imageStatuses}
              imageTimes={imageTimes}
              languages={LANGUAGES.filter((l) => selectedLanguages.includes(l.code))}
              screenshots={screenshots}
              costPerImage={costPerImage}
              onRetryImage={handleRetryImage}
              onRetryLang={handleRetryLang}
              ascIssuerId={ascIssuerId}
              ascKeyId={ascKeyId}
              ascP8Key={ascP8Key}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}
        />
      </main>
      ) : activePage === 'resizer' ? (
        <ScreenshotResizer />
      ) : (
        <ASOGenerator
          apiKey={apiKey}
          textModel={textModel}
          asoPrompt={asoPrompt}
          ascIssuerId={ascIssuerId}
          ascKeyId={ascKeyId}
          ascP8Key={ascP8Key}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      <footer className="app-footer">
        <span>© {new Date().getFullYear()} ASLIHAN İKİEL. {t('footer.rights')}
        </span>
      </footer>
    </div>
  );
}
