/**
 * Shared request validation and error-formatting helpers for server.ts.
 * Restored from the original inline implementations in server.ts.
 */

export function parseImageDataUrl(
  dataUrl: string
): { mimeType: string; base64Data: string } | null {
  if (!dataUrl.startsWith('data:')) return null;
  const marker = ';base64,';
  const idx = dataUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawMime = dataUrl.slice(5, idx).split(';')[0].trim().toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
    return null;
  }
  const base64Data = dataUrl.slice(idx + marker.length).replace(/\s+/g, '');
  if (!base64Data) return null;
  return { mimeType, base64Data };
}

export function sanitizeBbox(bbox: unknown): [number, number, number, number] | null {
  if (!Array.isArray(bbox) || bbox.length !== 4) return null;
  const nums = bbox.map((n) => Number(n));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [ymin, xmin, ymax, xmax] = nums.map((n) => Math.max(0, Math.min(1000, Math.round(n))));
  if (ymax <= ymin || xmax <= xmin) return null;
  return [ymin, xmin, ymax, xmax];
}

export type ServerGpsCheck =
  | { ok: true; gps: { lat: number; lng: number } | null }
  | { ok: false; error: string };

/**
 * Validates optional GPS coordinates supplied by the client.
 * Never invents coordinates: returns gps=null when none were supplied.
 */
export function validateOptionalServerGps(gps: unknown): ServerGpsCheck {
  if (!gps || typeof gps !== 'object') {
    return { ok: true, gps: null };
  }
  const raw = gps as { lat?: unknown; lng?: unknown };
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  ) {
    return { ok: true, gps: { lat, lng } };
  }
  if (raw.lat !== undefined || raw.lng !== undefined) {
    return {
      ok: false,
      error: 'Supplied GPS coordinates are out of valid range (lat -90..90, lng -180..180).',
    };
  }
  return { ok: true, gps: null };
}

export function formatGeminiError(error: unknown): {
  status: number;
  errorCode: string;
  message: string;
} {
  const rawMessage = error instanceof Error ? error.message : 'Unexpected server error.';

  let parsedMessage = rawMessage;
  let parsedCode: number | undefined;
  let parsedStatus: string | undefined;

  try {
    const jsonStart = rawMessage.indexOf('{');
    if (jsonStart !== -1) {
      const obj = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (obj?.error) {
        parsedCode = obj.error.code;
        parsedStatus = obj.error.status;
        if (obj.error.message) {
          parsedMessage = obj.error.message;
        }
      }
    }
  } catch {
    // Keep rawMessage when not embedded JSON
  }

  if (parsedMessage.includes('GEMINI_API_KEY')) {
    return { status: 503, errorCode: 'GEMINI_NOT_CONFIGURED', message: parsedMessage };
  }
  if (
    parsedCode === 403 ||
    parsedCode === 400 ||
    parsedStatus === 'PERMISSION_DENIED' ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      errorCode: 'GEMINI_AUTH_ERROR',
      message: 'Gemini API authentication failed. Live AI analysis is currently unavailable.',
    };
  }
  if (
    parsedCode === 429 ||
    parsedStatus === 'RESOURCE_EXHAUSTED' ||
    rawMessage.includes('RESOURCE_EXHAUSTED')
  ) {
    return {
      status: 429,
      errorCode: 'QUOTA_EXHAUSTED',
      message:
        'Gemini API free-tier quota is exhausted (429 RESOURCE_EXHAUSTED). Live Gemini analysis is temporarily unavailable; use Demo Mode to continue with clearly labeled simulated sample data.',
    };
  }
  if (
    parsedMessage.toLowerCase().includes('timeout') ||
    parsedMessage.toLowerCase().includes('aborted')
  ) {
    return {
      status: 504,
      errorCode: 'GEMINI_TIMEOUT',
      message: 'Gemini analysis request timed out. Live AI is temporarily unavailable.',
    };
  }
  if (
    rawMessage.toLowerCase().includes('fetch failed') ||
    rawMessage.toLowerCase().includes('enotfound') ||
    rawMessage.toLowerCase().includes('econnrefused') ||
    rawMessage.toLowerCase().includes('network')
  ) {
    return {
      status: 503,
      errorCode: 'GEMINI_UNAVAILABLE',
      message: 'Unable to reach Gemini API upstream service. Live AI is temporarily unavailable.',
    };
  }

  return {
    status: 500,
    errorCode: 'GEMINI_ERROR',
    message: parsedMessage.split('\n')[0].slice(0, 300),
  };
}
