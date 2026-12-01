import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable live Gemini image analysis.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 45000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface RawAnalyzeBody {
  imageDataUrl?: unknown;
  fileName?: unknown;
  sectorLabel?: unknown;
  disasterContext?: unknown;
  capturedAt?: unknown;
  gps?: {
    lat?: unknown;
    lng?: unknown;
  } | null;
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64Data: string } | null {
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

function sanitizeBbox(bbox: unknown): [number, number, number, number] | null {
  if (!Array.isArray(bbox) || bbox.length !== 4) return null;
  const nums = bbox.map((n) => Number(n));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [ymin, xmin, ymax, xmax] = nums.map((n) => Math.max(0, Math.min(1000, Math.round(n))));
  if (ymax <= ymin || xmax <= xmin) return null;
  return [ymin, xmin, ymax, xmax];
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isDailyQuota = msg.includes('GenerateRequestsPerDay') || msg.includes('free_tier_requests');
      const isTransient = !isDailyQuota && (msg.includes('503') || msg.includes('UNAVAILABLE'));
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 800 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function formatGeminiError(error: unknown): {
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/analyze-image', async (req, res) => {
    const startedAt = Date.now();
    try {
      const body = (req.body || {}) as RawAnalyzeBody;

      if (typeof body.imageDataUrl !== 'string') {
        res.status(400).json({ error: 'Missing imageDataUrl in request body.' });
        return;
      }

      const parsed = parseDataUrl(body.imageDataUrl);
      if (!parsed) {
        res.status(400).json({
          error: 'Invalid image format. Supported formats are JPEG, PNG, and WebP base64 data URLs.',
        });
        return;
      }

      // Validate optional GPS coordinates if supplied — never invent GPS coordinates
      let validatedGps: { lat: number; lng: number } | null = null;
      if (body.gps && typeof body.gps === 'object') {
        const lat = Number(body.gps.lat);
        const lng = Number(body.gps.lng);
        if (
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          lat >= -90 &&
          lat <= 90 &&
          lng >= -180 &&
          lng <= 180
        ) {
          validatedGps = { lat, lng };
        } else if (body.gps.lat !== undefined || body.gps.lng !== undefined) {
          res.status(400).json({
            error: 'Supplied GPS coordinates are out of valid range (lat -90..90, lng -180..180).',
          });
          return;
        }
      }

      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 120)
          : 'uploaded-aerial-image';
      const sectorLabel =
        typeof body.sectorLabel === 'string' && body.sectorLabel.trim()
          ? body.sectorLabel.trim().slice(0, 120)
          : 'Unassigned Sector';
      const disasterContext =
        typeof body.disasterContext === 'string' && body.disasterContext.trim()
          ? body.disasterContext.trim().slice(0, 80)
          : 'Flood / Aerial Disaster Assessment';

      console.log(
        `[/api/analyze-image] Starting Gemini analysis for "${fileName}" (${parsed.mimeType}, ~${Math.round(parsed.base64Data.length * 0.75 / 1024)} KB)`
      );

      const ai = getGeminiClient();

      const promptText = `Analyze this disaster / aerial reconnaissance image for emergency response triage.
Context provided by operator:
- Disaster Context: ${disasterContext}
- Sector / Label: ${sectorLabel}
- Source File: ${fileName}
- GPS Coordinates Supplied: ${validatedGps ? `${validatedGps.lat.toFixed(6)}, ${validatedGps.lng.toFixed(6)}` : 'None supplied (do not invent any coordinates)'}

Instructions:
1. Estimate counts ONLY for objects visibly discernible in the image: peopleCount, buildingsCount, vehiclesCount.
2. Estimate floodExtentPercent (0-100) representing visible surface area covered by floodwater or storm surge, and classify overall damageLevel ("Minimal", "Moderate", "Severe", or "Critical").
3. List up to 5 concise affectedAreas describing visible features (e.g., "Submerged residential street", "Elevated highway deck", "Harbor pier").
4. Produce up to 12 notable object detections in "detections", covering visible Person, Building, Vehicle, Flooded Structure, Blocked Road, or Rescue Craft instances.
   - Include normalized 0..1000 bounding box [ymin, xmin, ymax, xmax] ONLY when a distinct object or cluster can be localized reasonably; otherwise omit bbox.
   - Provide a brief, honest "confidenceNote" framed as a visual estimate (never claim ground-truth verification).
5. Write a concise 2-3 sentence "summary" framed strictly as an AI visual estimate requiring human verification.
6. Generate 3-4 explainable emergency response "recommendations" grounded directly in what is visible in the image, with priority ("Immediate", "High", "Medium", or "Monitor"), clear "rationale", and "suggestedUnit".`;

      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: parsed.mimeType,
                  data: parsed.base64Data,
                },
              },
              { text: promptText },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are an emergency management aerial imagery analyst. Produce structured visual estimates from the provided image only. Never invent GPS coordinates, addresses, or unverified accuracy percentages. Every observation must be explicitly framed as an AI visual estimate requiring human verification.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                peopleCount: { type: Type.INTEGER },
                buildingsCount: { type: Type.INTEGER },
                vehiclesCount: { type: Type.INTEGER },
                floodExtentPercent: { type: Type.INTEGER },
                damageLevel: {
                  type: Type.STRING,
                  enum: ['Minimal', 'Moderate', 'Severe', 'Critical'],
                },
                affectedAreas: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                summary: { type: Type.STRING },
                detections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      objectClass: {
                        type: Type.STRING,
                        enum: [
                          'Person',
                          'Building',
                          'Vehicle',
                          'Flooded Structure',
                          'Blocked Road',
                          'Rescue Craft',
                        ],
                      },
                      damageSeverity: {
                        type: Type.STRING,
                        enum: ['None', 'Minor', 'Moderate', 'Severe'],
                      },
                      confidenceNote: { type: Type.STRING },
                      bbox: {
                        type: Type.ARRAY,
                        items: { type: Type.INTEGER },
                      },
                    },
                    required: ['objectClass', 'damageSeverity', 'confidenceNote'],
                  },
                },
                recommendations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      priority: {
                        type: Type.STRING,
                        enum: ['Immediate', 'High', 'Medium', 'Monitor'],
                      },
                      title: { type: Type.STRING },
                      rationale: { type: Type.STRING },
                      suggestedUnit: { type: Type.STRING },
                    },
                    required: ['priority', 'title', 'rationale', 'suggestedUnit'],
                  },
                },
              },
              required: [
                'peopleCount',
                'buildingsCount',
                'vehiclesCount',
                'floodExtentPercent',
                'damageLevel',
                'affectedAreas',
                'summary',
                'detections',
                'recommendations',
              ],
            },
          },
        })
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty analysis response.' });
        return;
      }

      const data = JSON.parse(rawText) as {
        peopleCount?: number;
        buildingsCount?: number;
        vehiclesCount?: number;
        floodExtentPercent?: number;
        damageLevel?: string;
        affectedAreas?: string[];
        summary?: string;
        detections?: Array<{
          objectClass?: string;
          damageSeverity?: string;
          confidenceNote?: string;
          bbox?: unknown;
        }>;
        recommendations?: Array<{
          priority?: string;
          title?: string;
          rationale?: string;
          suggestedUnit?: string;
        }>;
      };

      const sanitizedDetections = (Array.isArray(data.detections) ? data.detections : []).map(
        (det, idx) => ({
          idSuffix: `d-${idx + 1}`,
          objectClass: det.objectClass || 'Building',
          damageSeverity: det.damageSeverity || 'Moderate',
          confidenceNote:
            det.confidenceNote || 'AI visual estimate requiring operator confirmation.',
          bbox: sanitizeBbox(det.bbox),
        })
      );

      console.log(
        `[/api/analyze-image] Completed in ${Date.now() - startedAt}ms (${sanitizedDetections.length} detections)`
      );

      res.json({
        model: 'gemini-4-hydrogen',
        analyzedAt: new Date().toISOString(),
        gps: validatedGps,
        peopleCount: Math.max(0, Math.round(Number(data.peopleCount) || 0)),
        buildingsCount: Math.max(0, Math.round(Number(data.buildingsCount) || 0)),
        vehiclesCount: Math.max(0, Math.round(Number(data.vehiclesCount) || 0)),
        floodExtentPercent: Math.max(0, Math.min(100, Math.round(Number(data.floodExtentPercent) || 0))),
        damageLevel: ['Minimal', 'Moderate', 'Severe', 'Critical'].includes(String(data.damageLevel))
          ? data.damageLevel
          : 'Moderate',
        affectedAreas: Array.isArray(data.affectedAreas)
          ? data.affectedAreas.map((a) => String(a)).slice(0, 6)
          : [],
        summary:
          typeof data.summary === 'string' && data.summary.trim()
            ? data.summary.trim()
            : 'AI visual estimate generated from uploaded imagery. Requires human verification.',
        detections: sanitizedDetections,
        recommendations: Array.isArray(data.recommendations)
          ? data.recommendations.slice(0, 6).map((rec) => ({
              priority: ['Immediate', 'High', 'Medium', 'Monitor'].includes(String(rec.priority))
                ? rec.priority
                : 'Medium',
              title: String(rec.title || 'Verify visual assessment'),
              rationale: String(
                rec.rationale || 'Derived from uploaded aerial image visual estimate.'
              ),
              suggestedUnit: String(rec.suggestedUnit || 'Field Assessment Team'),
            }))
          : [],
      });
    } catch (error) {
      console.error(`Error in /api/analyze-image after ${Date.now() - startedAt}ms:`, error);
      const { status, errorCode, message } = formatGeminiError(error);
      res.status(status).json({ error: message, errorCode });
    }
  });

  // Ensure unknown /api/* routes return JSON rather than SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', errorCode: 'API_NOT_FOUND' });
  });

  // Structured JSON handler for body-parser errors (e.g., payload too large or invalid JSON)
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.path.startsWith('/api/')) {
        next(err);
        return;
      }
      const typedErr = err as { status?: number; type?: string; message?: string };
      if (typedErr?.type === 'entity.too.large' || typedErr?.status === 413) {
        res.status(413).json({
          error: 'Uploaded image payload exceeds server size limit. Try a smaller image.',
          errorCode: 'PAYLOAD_TOO_LARGE',
        });
        return;
      }
      res.status(typedErr?.status || 400).json({
        error: typedErr?.message || 'Malformed API request payload.',
        errorCode: 'BAD_REQUEST',
      });
    }
  );

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DisasterAI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
