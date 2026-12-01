import { SAMPLE_AERIAL_PRESETS, SIMULATED_ASSESSMENTS } from '../data/simulatedData';
import {
  AssessmentRecord,
  DetectionRecord,
  GpsCoordinates,
  GpsSource,
  RecommendationRecord,
} from '../types/disaster';

interface BuildDemoAssessmentParams {
  imageUrl: string;
  fileName: string;
  sectorLabel: string;
  disasterType: string;
  gps: GpsCoordinates | null;
  gpsSource: GpsSource;
  sourcePresetId?: string | null;
}

export interface GeminiFallbackReason {
  shouldAutoSwitchToDemo: boolean;
  isQuotaError: boolean;
  bannerMessage: string;
}

/**
 * Classifies an HTTP status / error payload / caught error from `/api/analyze-image`
 * to determine whether live Gemini AI returned 429 or is unavailable (network failure,
 * proxy disconnect, backend absent, timeout, or upstream 5xx/403).
 * User-input 400 validation errors do not trigger auto-fallback.
 */
export function classifyGeminiApiFailure(params: {
  status?: number;
  errorCode?: string;
  serverMessage?: string;
  caughtError?: unknown;
}): GeminiFallbackReason {
  const { status, errorCode, serverMessage, caughtError } = params;

  if (status === 429 || errorCode === 'QUOTA_EXHAUSTED') {
    return {
      shouldAutoSwitchToDemo: true,
      isQuotaError: true,
      bannerMessage:
        serverMessage ||
        'Gemini API quota exhausted (429 RESOURCE_EXHAUSTED). Automatically switched to Demo Mode with clearly labeled simulated sample data.',
    };
  }

  if (
    status !== undefined &&
    (status >= 500 ||
      status === 403 ||
      status === 404 ||
      status === 405 ||
      status === 413 ||
      errorCode === 'GEMINI_UNAVAILABLE' ||
      errorCode === 'GEMINI_NOT_CONFIGURED' ||
      errorCode === 'GEMINI_TIMEOUT' ||
      errorCode === 'GEMINI_AUTH_ERROR' ||
      errorCode === 'GEMINI_ERROR')
  ) {
    return {
      shouldAutoSwitchToDemo: true,
      isQuotaError: false,
      bannerMessage:
        serverMessage ||
        `Gemini API is currently unavailable (HTTP ${status}). Automatically switched to Demo Mode with clearly labeled simulated sample data.`,
    };
  }

  if (caughtError instanceof DOMException && caughtError.name === 'AbortError') {
    return {
      shouldAutoSwitchToDemo: true,
      isQuotaError: false,
      bannerMessage:
        'Live Gemini analysis timed out. Automatically switched to Demo Mode with clearly labeled simulated sample data.',
    };
  }

  const rawMsg =
    caughtError instanceof Error
      ? caughtError.message
      : serverMessage || 'Live Gemini analysis service is unreachable.';
  const lower = rawMsg.toLowerCase();

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('non-json') ||
    lower.includes('unavailable') ||
    lower.includes('resource_exhausted') ||
    lower.includes('429')
  ) {
    return {
      shouldAutoSwitchToDemo: true,
      isQuotaError: lower.includes('429') || lower.includes('resource_exhausted'),
      bannerMessage:
        'Live Gemini API is currently unreachable (network or backend connection failed). Automatically switched to Demo Mode with clearly labeled simulated sample data.',
    };
  }

  // Client validation errors (HTTP 400 etc.) should be shown to operator without auto-fallback
  return {
    shouldAutoSwitchToDemo: false,
    isQuotaError: false,
    bannerMessage: rawMsg,
  };
}

/**
 * Generates a clearly labeled Simulated Demo AssessmentRecord using sample disaster
 * detection templates. Never runs Gemini API requests and never claims outputs are real AI.
 */
export function buildSimulatedDemoAssessment(
  params: BuildDemoAssessmentParams
): AssessmentRecord {
  if (!params.imageUrl || typeof params.imageUrl !== 'string') {
    throw new Error('Demo Mode could not read the staged image preview. Please re-upload an image.');
  }

  if (!Array.isArray(SIMULATED_ASSESSMENTS) || SIMULATED_ASSESSMENTS.length === 0) {
    throw new Error('Simulated sample disaster dataset is missing or empty.');
  }

  const nowIso = new Date().toISOString();
  const id = `sim-demo-${Date.now()}`;
  const cleanSector = params.sectorLabel.trim() || params.fileName || 'Demo Survey Sector';
  const title = `${cleanSector} (Simulated Demo)`;

  // Pick a matching simulated template if user loaded a preset, otherwise pick by disasterType
  let template = SIMULATED_ASSESSMENTS[0];
  if (params.sourcePresetId) {
    const idx = SAMPLE_AERIAL_PRESETS.findIndex((p) => p.id === params.sourcePresetId);
    if (idx >= 0 && SIMULATED_ASSESSMENTS[idx]) {
      template = SIMULATED_ASSESSMENTS[idx];
    }
  } else if (params.disasterType.toLowerCase().includes('coastal')) {
    template = SIMULATED_ASSESSMENTS[2] ?? SIMULATED_ASSESSMENTS[0];
  } else if (params.disasterType.toLowerCase().includes('riverine')) {
    template = SIMULATED_ASSESSMENTS[1] ?? SIMULATED_ASSESSMENTS[0];
  }

  if (!template || !Array.isArray(template.detections) || !Array.isArray(template.recommendations)) {
    throw new Error('Selected simulated sample template is invalid.');
  }

  const detections: DetectionRecord[] = template.detections.map((det, index) => ({
    id: `${id}-d${index + 1}`,
    assessmentId: id,
    assessmentTitle: title,
    objectClass: det.objectClass,
    damageSeverity: det.damageSeverity,
    bbox: det.bbox,
    timestamp: nowIso,
    gps: params.gps,
    gpsSource: params.gps ? params.gpsSource : 'Not Supplied',
    origin: 'Simulated Demo',
    isSimulated: true,
    confidenceNote: `Simulated demo sample record (${det.objectClass}) — not a real Gemini AI detection.`,
  }));

  const recommendations: RecommendationRecord[] = template.recommendations.map((rec, index) => ({
    id: `${id}-rec-${index + 1}`,
    assessmentId: id,
    assessmentTitle: title,
    priority: rec.priority,
    title: rec.title,
    rationale: `Simulated demo sample guidance: ${rec.rationale.replace(/^Simulated observation:\s*/i, '')}`,
    suggestedUnit: rec.suggestedUnit,
    origin: 'Simulated Demo',
    isSimulated: true,
    verificationStatus: 'Pending Review',
    createdAt: nowIso,
  }));

  return {
    id,
    title,
    sector: cleanSector,
    disasterType: params.disasterType,
    fileName: params.fileName || 'uploaded-image.jpg',
    imageUrl: params.imageUrl,
    timestamp: nowIso,
    gps: params.gps,
    gpsSource: params.gps ? params.gpsSource : 'Not Supplied',
    origin: 'Simulated Demo',
    isSimulated: true,
    modelUsed: null,
    peopleCount: template.peopleCount,
    buildingsCount: template.buildingsCount,
    vehiclesCount: template.vehiclesCount,
    floodExtentPercent: template.floodExtentPercent,
    damageLevel: template.damageLevel,
    affectedAreas: [...template.affectedAreas],
    summary:
      'Simulated Demo output (not generated by Gemini AI): Sample disaster detection counts and bounding boxes are attached for workflow evaluation because Demo Mode is active or live Gemini analysis was unavailable.',
    detections,
    recommendations,
  };
}
