import { isViteDev } from '../config/dev.js';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function devMockActive(apiKey) {
  return isViteDev && (!apiKey || String(apiKey).trim() === '');
}

const MOCK_IMAGE_MODELS = [
  { id: 'models/gemini-3.1-flash-image-preview', displayName: '[DEV] gemini-3.1-flash-image-preview (mock)' },
];
const MOCK_TEXT_MODELS = [
  { id: 'models/gemini-2.0-flash', displayName: '[DEV] gemini-2.0-flash (mock)' },
];

function mockAsoResult(language) {
  const label = language?.name || language?.code || 'locale';
  return {
    subtitle: `[DEV] ${label}`.slice(0, 30),
    keywords: 'dev,local,mock',
    promotional_text: `[DEV] Yerel önizleme metni — gerçek ASO için API anahtarı girin.`,
    description: `[DEV] Bu metin yalnızca npm run dev ile üretilen sahte çıktıdır.\n\nHedef dil: ${label}.\nÜretim build'inde Gemini API anahtarı gerekir.`,
  };
}

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'models/gemini-3.1-flash-image-preview';
const DEFAULT_TEXT_MODEL = 'models/gemini-2.0-flash';

export { DEFAULT_MODEL, DEFAULT_TEXT_MODEL };

export async function fetchImageModels(apiKey) {
  if (devMockActive(apiKey)) {
    return MOCK_IMAGE_MODELS;
  }
  const res = await fetch(`${API_BASE}?key=${apiKey}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `API error: ${res.status}`);
  }
  const data = await res.json();
  return (data.models || [])
    .filter((m) => {
      const methods = m.supportedGenerationMethods || [];
      return methods.includes('generateContent') && m.name?.toLowerCase().includes('image');
    })
    .map((m) => ({
      id: m.name,
      displayName: `${m.displayName || m.name} - (${m.name})`,
    }));
}

export async function fetchTextModels(apiKey) {
  if (devMockActive(apiKey)) {
    return MOCK_TEXT_MODELS;
  }
  const res = await fetch(`${API_BASE}?key=${apiKey}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `API error: ${res.status}`);
  }
  const data = await res.json();
  return (data.models || [])
    .filter((m) => {
      const methods = m.supportedGenerationMethods || [];
      return methods.includes('generateContent') && !m.name?.toLowerCase().includes('image');
    })
    .map((m) => ({
      id: m.name,
      displayName: `${m.displayName || m.name} - (${m.name})`,
    }));
}

export async function generateASOText(apiKey, prompt, model) {
  if (devMockActive(apiKey)) {
    const langMatch = prompt.match(/locale:\s*([^\s)]+)/i);
    const nameMatch = prompt.match(/Target language:\s*([^(]+)/i);
    const code = langMatch ? langMatch[1].trim() : 'und';
    const name = nameMatch ? nameMatch[1].trim() : code;
    await new Promise((r) => setTimeout(r, 350));
    return mockAsoResult({ name, code });
  }
  const selectedModel = model || DEFAULT_TEXT_MODEL;
  const modelPath = selectedModel.startsWith('models/') ? selectedModel : `models/${selectedModel}`;

  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
    },
  };

  const res = await fetch(`${API_BASE}/${modelPath}:generateContent?key=${apiKey}`.replace('models/models/', 'models/'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `API error: ${res.status}`);
  }

  const data = await res.json();
  if (data.candidates && data.candidates[0]) {
    const text = data.candidates[0].content.parts.map((p) => p.text || '').join('');
    return JSON.parse(text);
  }
  throw new Error('No response from API');
}

export async function generateBatchScreenshots(apiKey, screenshots, language, customPrompt, model) {
  if (devMockActive(apiKey)) {
    await new Promise((r) => setTimeout(r, 400));
    const out = [];
    for (const file of screenshots) {
      const base64 = await fileToBase64(file);
      out.push({ data: base64, mimeType: file.type || 'image/png' });
    }
    return out;
  }
  const imageParts = await Promise.all(
    screenshots.map(async (file) => {
      const base64 = await fileToBase64(file);
      return {
        inlineData: {
          data: base64,
          mimeType: file.type,
        },
      };
    })
  );

  const prompt = customPrompt
    .replace(/\{\{LANGUAGE_NAME\}\}/g, language.name)
    .replace(/\{\{LANGUAGE_CODE\}\}/g, language.code)
    .replace(/\{\{SCREENSHOT_COUNT\}\}/g, String(screenshots.length));

  const body = {
    contents: [
      {
        parts: [
          { text: prompt },
          ...imageParts,
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['Text', 'Image'],
    },
  };

  const selectedModel = model || DEFAULT_MODEL;
  const modelPath = selectedModel.startsWith('models/') ? selectedModel : `models/${selectedModel}`;

  const res = await fetch(`${API_BASE}/${modelPath}:generateContent?key=${apiKey}`.replace('models/models/', 'models/'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `API error: ${res.status}`);
  }

  const data = await res.json();

  const generatedImages = [];
  if (data.candidates && data.candidates[0]) {
    const parts = data.candidates[0].content.parts;
    for (const part of parts) {
      if (part.inlineData) {
        generatedImages.push({
          data: part.inlineData.data,
          mimeType: part.inlineData.mimeType,
        });
      }
    }
  }

  return generatedImages;
}

export async function generateSingleScreenshot(apiKey, file, language, customPrompt, model, index, total) {
  if (devMockActive(apiKey)) {
    await new Promise((r) => setTimeout(r, 250));
    const base64 = await fileToBase64(file);
    return {
      data: base64,
      mimeType: file.type || 'image/png',
    };
  }
  const base64 = await fileToBase64(file);
  const imagePart = {
    inlineData: {
      data: base64,
      mimeType: file.type,
    },
  };

  const prompt = customPrompt
    .replace(/\{\{LANGUAGE_NAME\}\}/g, language.name)
    .replace(/\{\{LANGUAGE_CODE\}\}/g, language.code)
    .replace(/\{\{SCREENSHOT_COUNT\}\}/g, String(total))
    + `\n\nThis is screenshot ${index + 1} of ${total}. Translate ONLY this single screenshot.`;

  const body = {
    contents: [
      {
        parts: [
          { text: prompt },
          imagePart,
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['Text', 'Image'],
    },
  };

  const selectedModel = model || DEFAULT_MODEL;
  const modelPath = selectedModel.startsWith('models/') ? selectedModel : `models/${selectedModel}`;

  const res = await fetch(`${API_BASE}/${modelPath}:generateContent?key=${apiKey}`.replace('models/models/', 'models/'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `API error: ${res.status}`);
  }

  const data = await res.json();

  if (data.candidates && data.candidates[0]) {
    const parts = data.candidates[0].content.parts;
    for (const part of parts) {
      if (part.inlineData) {
        return {
          data: part.inlineData.data,
          mimeType: part.inlineData.mimeType,
        };
      }
    }
  }

  return null;
}
