import { SignJWT, importPKCS8 } from 'jose';

const API_BASE = '/api/appstore';

export async function generateToken(issuerId, keyId, privateKeyPem) {
  const privateKey = await importPKCS8(privateKeyPem, 'ES256');

  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: keyId, typ: 'JWT' })
    .setIssuer(issuerId)
    .setIssuedAt(now)
    .setExpirationTime(now + 20 * 60)
    .setAudience('appstoreconnect-v1')
    .sign(privateKey);

  return token;
}

async function apiFetch(path, token, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const errors = body.errors?.map((e) => e.detail || e.title).join('; ') || res.statusText;
    throw new Error(`App Store Connect API: ${errors}`);
  }

  return res.json();
}

export async function fetchApps(token) {
  const data = await apiFetch('/v1/apps?fields[apps]=name,bundleId&limit=200', token);
  return data.data.map((app) => ({
    id: app.id,
    name: app.attributes.name,
    bundleId: app.attributes.bundleId,
  }));
}

export async function fetchAppInfos(token, appId) {
  const data = await apiFetch(`/v1/apps/${encodeURIComponent(appId)}/appInfos`, token);
  return data.data;
}

export async function fetchAppInfoLocalizations(token, appInfoId) {
  const data = await apiFetch(`/v1/appInfos/${encodeURIComponent(appInfoId)}/appInfoLocalizations?limit=200`, token);
  return data.data;
}

export async function fetchEditableVersion(token, appId) {
  const data = await apiFetch(
    `/v1/apps/${encodeURIComponent(appId)}/appStoreVersions?filter[appStoreState]=PREPARE_FOR_SUBMISSION,DEVELOPER_REJECTED,REJECTED,METADATA_REJECTED,WAITING_FOR_REVIEW,WAITING_FOR_EXPORT_COMPLIANCE,IN_REVIEW,PENDING_DEVELOPER_RELEASE,PENDING_APPLE_RELEASE,READY_FOR_REVIEW&limit=5`,
    token,
  );
  if (data.data.length === 0) return null;
  return data.data[0];
}

export async function fetchVersionLocalizations(token, versionId) {
  const data = await apiFetch(
    `/v1/appStoreVersions/${encodeURIComponent(versionId)}/appStoreVersionLocalizations?limit=200`,
    token,
  );
  return data.data;
}

export async function updateAppInfoLocalization(token, localizationId, { subtitle }) {
  return apiFetch(`/v1/appInfoLocalizations/${encodeURIComponent(localizationId)}`, token, {
    method: 'PATCH',
    body: JSON.stringify({
      data: {
        type: 'appInfoLocalizations',
        id: localizationId,
        attributes: { subtitle },
      },
    }),
  });
}

export async function createAppInfoLocalization(token, appInfoId, locale, { subtitle }) {
  return apiFetch('/v1/appInfoLocalizations', token, {
    method: 'POST',
    body: JSON.stringify({
      data: {
        type: 'appInfoLocalizations',
        attributes: { locale, subtitle },
        relationships: {
          appInfo: { data: { type: 'appInfos', id: appInfoId } },
        },
      },
    }),
  });
}

export async function updateVersionLocalization(token, localizationId, { description, keywords, promotionalText }) {
  const attributes = {};
  if (description !== undefined) attributes.description = description;
  if (keywords !== undefined) attributes.keywords = keywords;
  if (promotionalText !== undefined) attributes.promotionalText = promotionalText;

  return apiFetch(`/v1/appStoreVersionLocalizations/${encodeURIComponent(localizationId)}`, token, {
    method: 'PATCH',
    body: JSON.stringify({
      data: {
        type: 'appStoreVersionLocalizations',
        id: localizationId,
        attributes,
      },
    }),
  });
}

export async function createVersionLocalization(token, versionId, locale, { description, keywords, promotionalText }) {
  const attributes = { locale };
  if (description !== undefined) attributes.description = description;
  if (keywords !== undefined) attributes.keywords = keywords;
  if (promotionalText !== undefined) attributes.promotionalText = promotionalText;

  return apiFetch('/v1/appStoreVersionLocalizations', token, {
    method: 'POST',
    body: JSON.stringify({
      data: {
        type: 'appStoreVersionLocalizations',
        attributes,
        relationships: {
          appStoreVersion: { data: { type: 'appStoreVersions', id: versionId } },
        },
      },
    }),
  });
}

export async function pushLocalization(token, appInfoId, versionId, locale, asoResult, existingAppInfoLocs, existingVersionLocs) {
  const appInfoLoc = existingAppInfoLocs.find((l) => l.attributes.locale === locale);
  if (appInfoLoc) {
    await updateAppInfoLocalization(token, appInfoLoc.id, { subtitle: asoResult.subtitle });
  } else {
    await createAppInfoLocalization(token, appInfoId, locale, { subtitle: asoResult.subtitle });
  }

  const versionLoc = existingVersionLocs.find((l) => l.attributes.locale === locale);
  const versionData = {
    description: asoResult.description,
    keywords: asoResult.keywords,
    promotionalText: asoResult.promotional_text,
  };

  if (versionLoc) {
    await updateVersionLocalization(token, versionLoc.id, versionData);
  } else {
    await createVersionLocalization(token, versionId, locale, versionData);
  }

  return { success: true };
}

const DISPLAY_TYPE_MAP = {
  '1242x2688': 'APP_IPHONE_65',
  '2688x1242': 'APP_IPHONE_65',
  '1284x2778': 'APP_IPHONE_67',
  '2778x1284': 'APP_IPHONE_67',
  '1290x2796': 'APP_IPHONE_67',
  '2796x1290': 'APP_IPHONE_67',
  '1320x2868': 'APP_IPHONE_67',
  '2868x1320': 'APP_IPHONE_67',
  '2048x2732': 'APP_IPAD_PRO_129',
  '2732x2048': 'APP_IPAD_PRO_129',
  '2064x2752': 'APP_IPAD_PRO_3GEN_129',
  '2752x2064': 'APP_IPAD_PRO_3GEN_129',
};

export function resolveDisplayType(width, height) {
  const key = `${width}x${height}`;
  return DISPLAY_TYPE_MAP[key] || null;
}

export function getAvailableDisplayTypes() {
  return DISPLAY_TYPE_MAP;
}

async function fetchScreenshotSets(token, versionLocalizationId) {
  const data = await apiFetch(
    `/v1/appStoreVersionLocalizations/${encodeURIComponent(versionLocalizationId)}/appScreenshotSets?limit=50`,
    token,
  );
  return data.data;
}

async function createScreenshotSet(token, versionLocalizationId, screenshotDisplayType) {
  const data = await apiFetch('/v1/appScreenshotSets', token, {
    method: 'POST',
    body: JSON.stringify({
      data: {
        type: 'appScreenshotSets',
        attributes: { screenshotDisplayType },
        relationships: {
          appStoreVersionLocalization: {
            data: { type: 'appStoreVersionLocalizations', id: versionLocalizationId },
          },
        },
      },
    }),
  });
  return data.data;
}

async function fetchScreenshotsInSet(token, screenshotSetId) {
  const data = await apiFetch(
    `/v1/appScreenshotSets/${encodeURIComponent(screenshotSetId)}/appScreenshots?limit=50`,
    token,
  );
  return data.data;
}

async function deleteScreenshot(token, screenshotId) {
  await fetch(`${API_BASE}/v1/appScreenshots/${encodeURIComponent(screenshotId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function reserveScreenshot(token, screenshotSetId, fileName, fileSize) {
  const data = await apiFetch('/v1/appScreenshots', token, {
    method: 'POST',
    body: JSON.stringify({
      data: {
        type: 'appScreenshots',
        attributes: { fileName, fileSize },
        relationships: {
          appScreenshotSet: {
            data: { type: 'appScreenshotSets', id: screenshotSetId },
          },
        },
      },
    }),
  });
  return data.data;
}

async function uploadScreenshotAsset(uploadOperations, fileBytes) {
  for (const op of uploadOperations) {
    const chunk = fileBytes.slice(op.offset, op.offset + op.length);
    const headers = {};
    for (const h of op.requestHeaders) {
      headers[h.name] = h.value;
    }
    const res = await fetch(op.url, {
      method: op.method,
      headers,
      body: chunk,
    });
    if (!res.ok) {
      throw new Error(`Upload failed: ${res.status} ${res.statusText}`);
    }
  }
}

async function commitScreenshot(token, screenshotId, sourceFileChecksum) {
  return apiFetch(`/v1/appScreenshots/${encodeURIComponent(screenshotId)}`, token, {
    method: 'PATCH',
    body: JSON.stringify({
      data: {
        type: 'appScreenshots',
        id: screenshotId,
        attributes: {
          uploaded: true,
          sourceFileChecksum,
        },
      },
    }),
  });
}

async function computeMD5(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  function md5(buffer) {
    function safeAdd(x, y) { const lsw = (x & 0xffff) + (y & 0xffff); return ((x >> 16) + (y >> 16) + (lsw >> 16)) << 16 | lsw & 0xffff; }
    function bitRotateLeft(num, cnt) { return num << cnt | num >>> 32 - cnt; }
    function md5cmn(q, a, b, x, s, t) { return safeAdd(bitRotateLeft(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b); }
    function ff(a, b, c, d, x, s, t) { return md5cmn(b & c | ~b & d, a, b, x, s, t); }
    function gg(a, b, c, d, x, s, t) { return md5cmn(b & d | c & ~d, a, b, x, s, t); }
    function hh(a, b, c, d, x, s, t) { return md5cmn(b ^ c ^ d, a, b, x, s, t); }
    function ii(a, b, c, d, x, s, t) { return md5cmn(c ^ (b | ~d), a, b, x, s, t); }

    const n = buffer.length;
    let a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
    const tail = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    let i;
    for (i = 64; i <= n; i += 64) {
      const x = [];
      for (let j = i - 64; j < i; j += 4) x.push(buffer[j] | buffer[j + 1] << 8 | buffer[j + 2] << 16 | buffer[j + 3] << 24);
      let aa = a, bb = b, cc = c, dd = d;
      a = ff(a, b, c, d, x[0], 7, -680876936); d = ff(d, a, b, c, x[1], 12, -389564586); c = ff(c, d, a, b, x[2], 17, 606105819); b = ff(b, c, d, a, x[3], 22, -1044525330);
      a = ff(a, b, c, d, x[4], 7, -176418897); d = ff(d, a, b, c, x[5], 12, 1200080426); c = ff(c, d, a, b, x[6], 17, -1473231341); b = ff(b, c, d, a, x[7], 22, -45705983);
      a = ff(a, b, c, d, x[8], 7, 1770035416); d = ff(d, a, b, c, x[9], 12, -1958414417); c = ff(c, d, a, b, x[10], 17, -42063); b = ff(b, c, d, a, x[11], 22, -1990404162);
      a = ff(a, b, c, d, x[12], 7, 1804603682); d = ff(d, a, b, c, x[13], 12, -40341101); c = ff(c, d, a, b, x[14], 17, -1502002290); b = ff(b, c, d, a, x[15], 22, 1236535329);
      a = gg(a, b, c, d, x[1], 5, -165796510); d = gg(d, a, b, c, x[6], 9, -1069501632); c = gg(c, d, a, b, x[11], 14, 643717713); b = gg(b, c, d, a, x[0], 20, -373897302);
      a = gg(a, b, c, d, x[5], 5, -701558691); d = gg(d, a, b, c, x[10], 9, 38016083); c = gg(c, d, a, b, x[15], 14, -660478335); b = gg(b, c, d, a, x[4], 20, -405537848);
      a = gg(a, b, c, d, x[9], 5, 568446438); d = gg(d, a, b, c, x[14], 9, -1019803690); c = gg(c, d, a, b, x[3], 14, -187363961); b = gg(b, c, d, a, x[8], 20, 1163531501);
      a = gg(a, b, c, d, x[13], 5, -1444681467); d = gg(d, a, b, c, x[2], 9, -51403784); c = gg(c, d, a, b, x[7], 14, 1735328473); b = gg(b, c, d, a, x[12], 20, -1926607734);
      a = hh(a, b, c, d, x[5], 4, -378558); d = hh(d, a, b, c, x[8], 11, -2022574463); c = hh(c, d, a, b, x[11], 16, 1839030562); b = hh(b, c, d, a, x[14], 23, -35309556);
      a = hh(a, b, c, d, x[1], 4, -1530992060); d = hh(d, a, b, c, x[4], 11, 1272893353); c = hh(c, d, a, b, x[7], 16, -155497632); b = hh(b, c, d, a, x[10], 23, -1094730640);
      a = hh(a, b, c, d, x[13], 4, 681279174); d = hh(d, a, b, c, x[0], 11, -358537222); c = hh(c, d, a, b, x[3], 16, -722521979); b = hh(b, c, d, a, x[6], 23, 76029189);
      a = hh(a, b, c, d, x[9], 4, -640364487); d = hh(d, a, b, c, x[12], 11, -421815835); c = hh(c, d, a, b, x[15], 16, 530742520); b = hh(b, c, d, a, x[2], 23, -995338651);
      a = ii(a, b, c, d, x[0], 6, -198630844); d = ii(d, a, b, c, x[7], 10, 1126891415); c = ii(c, d, a, b, x[14], 15, -1416354905); b = ii(b, c, d, a, x[5], 21, -57434055);
      a = ii(a, b, c, d, x[12], 6, 1700485571); d = ii(d, a, b, c, x[3], 10, -1894986606); c = ii(c, d, a, b, x[10], 15, -1051523); b = ii(b, c, d, a, x[1], 21, -2054922799);
      a = ii(a, b, c, d, x[8], 6, 1873313359); d = ii(d, a, b, c, x[15], 10, -30611744); c = ii(c, d, a, b, x[6], 15, -1560198380); b = ii(b, c, d, a, x[13], 21, 1309151649);
      a = ii(a, b, c, d, x[4], 6, -145523070); d = ii(d, a, b, c, x[11], 10, -1120210379); c = ii(c, d, a, b, x[2], 15, 718787259); b = ii(b, c, d, a, x[9], 21, -343485551);
      a = safeAdd(a, aa); b = safeAdd(b, bb); c = safeAdd(c, cc); d = safeAdd(d, dd);
    }
    const remaining = n - (i - 64);
    for (let j = 0; j < 16; j++) tail[j] = 0;
    for (let j = 0; j < remaining; j++) {
      tail[j >> 2] |= buffer[i - 64 + j] << (j % 4 << 3);
    }
    tail[remaining >> 2] |= 0x80 << (remaining % 4 << 3);
    if (remaining > 55) {
      let aa = a, bb = b, cc = c, dd = d;
      const x = tail;
      a = ff(a, b, c, d, x[0], 7, -680876936); d = ff(d, a, b, c, x[1], 12, -389564586); c = ff(c, d, a, b, x[2], 17, 606105819); b = ff(b, c, d, a, x[3], 22, -1044525330);
      a = ff(a, b, c, d, x[4], 7, -176418897); d = ff(d, a, b, c, x[5], 12, 1200080426); c = ff(c, d, a, b, x[6], 17, -1473231341); b = ff(b, c, d, a, x[7], 22, -45705983);
      a = ff(a, b, c, d, x[8], 7, 1770035416); d = ff(d, a, b, c, x[9], 12, -1958414417); c = ff(c, d, a, b, x[10], 17, -42063); b = ff(b, c, d, a, x[11], 22, -1990404162);
      a = ff(a, b, c, d, x[12], 7, 1804603682); d = ff(d, a, b, c, x[13], 12, -40341101); c = ff(c, d, a, b, x[14], 17, -1502002290); b = ff(b, c, d, a, x[15], 22, 1236535329);
      a = gg(a, b, c, d, x[1], 5, -165796510); d = gg(d, a, b, c, x[6], 9, -1069501632); c = gg(c, d, a, b, x[11], 14, 643717713); b = gg(b, c, d, a, x[0], 20, -373897302);
      a = gg(a, b, c, d, x[5], 5, -701558691); d = gg(d, a, b, c, x[10], 9, 38016083); c = gg(c, d, a, b, x[15], 14, -660478335); b = gg(b, c, d, a, x[4], 20, -405537848);
      a = gg(a, b, c, d, x[9], 5, 568446438); d = gg(d, a, b, c, x[14], 9, -1019803690); c = gg(c, d, a, b, x[3], 14, -187363961); b = gg(b, c, d, a, x[8], 20, 1163531501);
      a = gg(a, b, c, d, x[13], 5, -1444681467); d = gg(d, a, b, c, x[2], 9, -51403784); c = gg(c, d, a, b, x[7], 14, 1735328473); b = gg(b, c, d, a, x[12], 20, -1926607734);
      a = hh(a, b, c, d, x[5], 4, -378558); d = hh(d, a, b, c, x[8], 11, -2022574463); c = hh(c, d, a, b, x[11], 16, 1839030562); b = hh(b, c, d, a, x[14], 23, -35309556);
      a = hh(a, b, c, d, x[1], 4, -1530992060); d = hh(d, a, b, c, x[4], 11, 1272893353); c = hh(c, d, a, b, x[7], 16, -155497632); b = hh(b, c, d, a, x[10], 23, -1094730640);
      a = hh(a, b, c, d, x[13], 4, 681279174); d = hh(d, a, b, c, x[0], 11, -358537222); c = hh(c, d, a, b, x[3], 16, -722521979); b = hh(b, c, d, a, x[6], 23, 76029189);
      a = hh(a, b, c, d, x[9], 4, -640364487); d = hh(d, a, b, c, x[12], 11, -421815835); c = hh(c, d, a, b, x[15], 16, 530742520); b = hh(b, c, d, a, x[2], 23, -995338651);
      a = ii(a, b, c, d, x[0], 6, -198630844); d = ii(d, a, b, c, x[7], 10, 1126891415); c = ii(c, d, a, b, x[14], 15, -1416354905); b = ii(b, c, d, a, x[5], 21, -57434055);
      a = ii(a, b, c, d, x[12], 6, 1700485571); d = ii(d, a, b, c, x[3], 10, -1894986606); c = ii(c, d, a, b, x[10], 15, -1051523); b = ii(b, c, d, a, x[1], 21, -2054922799);
      a = ii(a, b, c, d, x[8], 6, 1873313359); d = ii(d, a, b, c, x[15], 10, -30611744); c = ii(c, d, a, b, x[6], 15, -1560198380); b = ii(b, c, d, a, x[13], 21, 1309151649);
      a = ii(a, b, c, d, x[4], 6, -145523070); d = ii(d, a, b, c, x[11], 10, -1120210379); c = ii(c, d, a, b, x[2], 15, 718787259); b = ii(b, c, d, a, x[9], 21, -343485551);
      a = safeAdd(a, aa); b = safeAdd(b, bb); c = safeAdd(c, cc); d = safeAdd(d, dd);
      for (let j = 0; j < 16; j++) tail[j] = 0;
    }
    tail[14] = n * 8;
    tail[15] = 0;
    {
      let aa = a, bb = b, cc = c, dd = d;
      const x = tail;
      a = ff(a, b, c, d, x[0], 7, -680876936); d = ff(d, a, b, c, x[1], 12, -389564586); c = ff(c, d, a, b, x[2], 17, 606105819); b = ff(b, c, d, a, x[3], 22, -1044525330);
      a = ff(a, b, c, d, x[4], 7, -176418897); d = ff(d, a, b, c, x[5], 12, 1200080426); c = ff(c, d, a, b, x[6], 17, -1473231341); b = ff(b, c, d, a, x[7], 22, -45705983);
      a = ff(a, b, c, d, x[8], 7, 1770035416); d = ff(d, a, b, c, x[9], 12, -1958414417); c = ff(c, d, a, b, x[10], 17, -42063); b = ff(b, c, d, a, x[11], 22, -1990404162);
      a = ff(a, b, c, d, x[12], 7, 1804603682); d = ff(d, a, b, c, x[13], 12, -40341101); c = ff(c, d, a, b, x[14], 17, -1502002290); b = ff(b, c, d, a, x[15], 22, 1236535329);
      a = gg(a, b, c, d, x[1], 5, -165796510); d = gg(d, a, b, c, x[6], 9, -1069501632); c = gg(c, d, a, b, x[11], 14, 643717713); b = gg(b, c, d, a, x[0], 20, -373897302);
      a = gg(a, b, c, d, x[5], 5, -701558691); d = gg(d, a, b, c, x[10], 9, 38016083); c = gg(c, d, a, b, x[15], 14, -660478335); b = gg(b, c, d, a, x[4], 20, -405537848);
      a = gg(a, b, c, d, x[9], 5, 568446438); d = gg(d, a, b, c, x[14], 9, -1019803690); c = gg(c, d, a, b, x[3], 14, -187363961); b = gg(b, c, d, a, x[8], 20, 1163531501);
      a = gg(a, b, c, d, x[13], 5, -1444681467); d = gg(d, a, b, c, x[2], 9, -51403784); c = gg(c, d, a, b, x[7], 14, 1735328473); b = gg(b, c, d, a, x[12], 20, -1926607734);
      a = hh(a, b, c, d, x[5], 4, -378558); d = hh(d, a, b, c, x[8], 11, -2022574463); c = hh(c, d, a, b, x[11], 16, 1839030562); b = hh(b, c, d, a, x[14], 23, -35309556);
      a = hh(a, b, c, d, x[1], 4, -1530992060); d = hh(d, a, b, c, x[4], 11, 1272893353); c = hh(c, d, a, b, x[7], 16, -155497632); b = hh(b, c, d, a, x[10], 23, -1094730640);
      a = hh(a, b, c, d, x[13], 4, 681279174); d = hh(d, a, b, c, x[0], 11, -358537222); c = hh(c, d, a, b, x[3], 16, -722521979); b = hh(b, c, d, a, x[6], 23, 76029189);
      a = hh(a, b, c, d, x[9], 4, -640364487); d = hh(d, a, b, c, x[12], 11, -421815835); c = hh(c, d, a, b, x[15], 16, 530742520); b = hh(b, c, d, a, x[2], 23, -995338651);
      a = ii(a, b, c, d, x[0], 6, -198630844); d = ii(d, a, b, c, x[7], 10, 1126891415); c = ii(c, d, a, b, x[14], 15, -1416354905); b = ii(b, c, d, a, x[5], 21, -57434055);
      a = ii(a, b, c, d, x[12], 6, 1700485571); d = ii(d, a, b, c, x[3], 10, -1894986606); c = ii(c, d, a, b, x[10], 15, -1051523); b = ii(b, c, d, a, x[1], 21, -2054922799);
      a = ii(a, b, c, d, x[8], 6, 1873313359); d = ii(d, a, b, c, x[15], 10, -30611744); c = ii(c, d, a, b, x[6], 15, -1560198380); b = ii(b, c, d, a, x[13], 21, 1309151649);
      a = ii(a, b, c, d, x[4], 6, -145523070); d = ii(d, a, b, c, x[11], 10, -1120210379); c = ii(c, d, a, b, x[2], 15, 718787259); b = ii(b, c, d, a, x[9], 21, -343485551);
      a = safeAdd(a, aa); b = safeAdd(b, bb); c = safeAdd(c, cc); d = safeAdd(d, dd);
    }
    return [a, b, c, d].map((v) => {
      let hex = '';
      for (let j = 0; j < 4; j++) hex += ((v >> (j * 8)) & 0xff).toString(16).padStart(2, '0');
      return hex;
    }).join('');
  }

  return md5(bytes);
}

export function resizeImageToBlob(base64, mimeType, targetWidth, targetHeight) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas toBlob failed'));
      }, mimeType === 'image/png' ? 'image/png' : 'image/jpeg', 0.95);
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = `data:${mimeType};base64,${base64}`;
  });
}

export async function uploadScreenshot(token, versionLocalizationId, displayType, imageBlob, fileName) {
  const existingSets = await fetchScreenshotSets(token, versionLocalizationId);
  let screenshotSet = existingSets.find((s) => s.attributes.screenshotDisplayType === displayType);
  if (!screenshotSet) {
    screenshotSet = await createScreenshotSet(token, versionLocalizationId, displayType);
  }

  const existingScreenshots = await fetchScreenshotsInSet(token, screenshotSet.id);
  if (existingScreenshots.length >= 10) {
    await deleteScreenshot(token, existingScreenshots[0].id);
  }

  const fileArrayBuffer = await imageBlob.arrayBuffer();
  const fileBytes = new Uint8Array(fileArrayBuffer);
  const reservation = await reserveScreenshot(token, screenshotSet.id, fileName, fileBytes.length);

  const uploadOps = reservation.attributes.uploadOperations;
  await uploadScreenshotAsset(uploadOps, fileBytes);

  const checksum = await computeMD5(fileArrayBuffer);
  await commitScreenshot(token, reservation.id, checksum);

  return { success: true };
}
