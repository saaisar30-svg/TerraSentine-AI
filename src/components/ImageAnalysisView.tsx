import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  FileJson,
  FileSpreadsheet,
  Loader2,
  MapPin,
  Upload,
} from 'lucide-react';
import { SAMPLE_AERIAL_PRESETS } from '../data/simulatedData';
import {
  AssessmentRecord,
  DamageLevel,
  DetectionRecord,
  GpsCoordinates,
  GpsSource,
  NormalizedBbox,
  ObjectClass,
  RecommendationPriority,
  RecommendationRecord,
} from '../types/disaster';
import {
  buildSimulatedDemoAssessment,
  classifyGeminiApiFailure,
} from '../utils/demoFallback';
import { extractExifGpsFromFile } from '../utils/exifGps';
import {
  buildDetectionsCsv,
  buildDetectionsGeoJson,
  triggerFileDownload,
} from '../utils/exporters';
import { AnnotatedImageViewer } from './AnnotatedImageViewer';

interface ImageAnalysisViewProps {
  selectedAssessment: AssessmentRecord | null;
  demoMode: boolean;
  geminiQuotaMessage: string | null;
  onToggleDemoMode: (enabled: boolean) => void;
  onGeminiQuotaError: (message: string | null) => void;
  onAnalysisComplete: (assessment: AssessmentRecord) => void;
  onSelectAssessment: (id: string) => void;
  onOpenMap: () => void;
  onOpenRecommendations: () => void;
  onOpenReports: () => void;
}

interface ApiAnalyzeResponse {
  model: string;
  analyzedAt: string;
  gps: GpsCoordinates | null;
  peopleCount: number;
  buildingsCount: number;
  vehiclesCount: number;
  floodExtentPercent: number;
  damageLevel: DamageLevel;
  affectedAreas: string[];
  summary: string;
  detections: Array<{
    idSuffix: string;
    objectClass: ObjectClass;
    damageSeverity: 'None' | 'Minor' | 'Moderate' | 'Severe';
    confidenceNote: string;
    bbox: NormalizedBbox | null;
  }>;
  recommendations: Array<{
    priority: RecommendationPriority;
    title: string;
    rationale: string;
    suggestedUnit: string;
  }>;
}

async function fileToNormalizedJpegDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed reading image file.'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const width = Math.max(1, Math.round((img.naturalWidth || 1024) * scale));
        const height = Math.max(1, Math.round((img.naturalHeight || 768) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

async function urlToJpegDataUrl(url: string): Promise<string> {
  try {
    const response = await fetch(url);
    if (response.ok) {
      const blob = await response.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Could not convert sample image to data URL.'));
          }
        };
        reader.onerror = () => reject(new Error('Failed converting sample image.'));
        reader.readAsDataURL(blob);
      });
    }
  } catch {
    // Fall back to loading via Image + Canvas if fetch is unavailable
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 1024;
        canvas.height = img.naturalHeight || 768;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(url);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      } catch {
        resolve(url);
      }
    };
    img.onerror = () =>
      reject(new Error('Unable to load sample image asset. Please upload a local image file.'));
    img.src = url;
  });
}

export const ImageAnalysisView: React.FC<ImageAnalysisViewProps> = ({
  selectedAssessment,
  demoMode,
  geminiQuotaMessage,
  onToggleDemoMode,
  onGeminiQuotaError,
  onAnalysisComplete,
  onOpenMap,
  onOpenRecommendations,
  onOpenReports,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resultSectionRef = useRef<HTMLDivElement | null>(null);

  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [sourcePresetId, setSourcePresetId] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [sectorLabel, setSectorLabel] = useState<string>('');
  const [disasterType, setDisasterType] = useState<string>('Inland Flash Flood');
  const [latInput, setLatInput] = useState<string>('');
  const [lngInput, setLngInput] = useState<string>('');
  const [gpsSource, setGpsSource] = useState<GpsSource>('Not Supplied');
  const [exifNotice, setExifNotice] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isQuotaError, setIsQuotaError] = useState<boolean>(false);
  const [autoFallbackNotice, setAutoFallbackNotice] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [activeDetectionId, setActiveDetectionId] = useState<string | null>(null);
  const [hasStagedUnanalyzedUpload, setHasStagedUnanalyzedUpload] = useState<boolean>(false);

  const handleFileSelected = async (file: File) => {
    setErrorMsg(null);
    setIsQuotaError(false);
    setAutoFallbackNotice(null);
    setSuccessNotice(null);

    const isImageMime = file.type.startsWith('image/');
    const isImageExt = /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name);
    if (!isImageMime && !isImageExt) {
      setErrorMsg('Unsupported file format. Please upload a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg('Image exceeds the 20 MB upload limit. Please select a smaller file.');
      return;
    }

    try {
      const [dataUrl, exifGps] = await Promise.all([
        fileToNormalizedJpegDataUrl(file),
        extractExifGpsFromFile(file),
      ]);
      setPreviewDataUrl(dataUrl);
      setSourcePresetId(null);
      setFileName(file.name);
      setSectorLabel(file.name.replace(/\.[^.]+$/, ''));
      setHasStagedUnanalyzedUpload(true);

      if (exifGps) {
        setLatInput(String(exifGps.lat));
        setLngInput(String(exifGps.lng));
        setGpsSource('EXIF Metadata');
        setExifNotice(
          `Extracted EXIF GPS coordinates: ${exifGps.lat.toFixed(6)}, ${exifGps.lng.toFixed(6)}`
        );
      } else {
        setLatInput('');
        setLngInput('');
        setGpsSource('Not Supplied');
        setExifNotice(
          'No EXIF GPS metadata found in image. Coordinates remain "Not supplied" unless entered manually.'
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process selected image.');
    }
  };

  const handleLoadSamplePreset = async (presetId: string, includeSampleGps: boolean) => {
    const preset = SAMPLE_AERIAL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setErrorMsg(null);
    setIsQuotaError(false);
    setAutoFallbackNotice(null);
    setSuccessNotice(null);
    try {
      const dataUrl = await urlToJpegDataUrl(preset.imageUrl);
      setPreviewDataUrl(dataUrl);
      setSourcePresetId(preset.id);
      setFileName(preset.fileName);
      setSectorLabel(preset.sector);
      setDisasterType(preset.disasterType);
      setHasStagedUnanalyzedUpload(true);
      if (includeSampleGps) {
        setLatInput(String(preset.suggestedGps.lat));
        setLngInput(String(preset.suggestedGps.lng));
        setGpsSource('Operator Supplied');
        setExifNotice('Loaded sample aerial scene with operator-supplied reference coordinates.');
      } else {
        setLatInput('');
        setLngInput('');
        setGpsSource('Not Supplied');
        setExifNotice('Loaded sample aerial scene without GPS coordinates.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load sample aerial preset.');
    }
  };

  const parseOptionalGps = (): { ok: true; gps: GpsCoordinates | null } | { ok: false } => {
    const trimmedLat = latInput.trim();
    const trimmedLng = lngInput.trim();
    if (!trimmedLat && !trimmedLng) {
      return { ok: true, gps: null };
    }
    if (!trimmedLat || !trimmedLng) {
      setErrorMsg('Enter both latitude and longitude, or leave both blank.');
      return { ok: false };
    }
    const lat = Number(trimmedLat);
    const lng = Number(trimmedLng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setErrorMsg('Latitude must be between -90 and 90, and longitude between -180 and 180.');
      return { ok: false };
    }
    return { ok: true, gps: { lat, lng } };
  };

  const runDemoFallbackOnStagedImage = (autoFallbackReason?: string) => {
    if (!previewDataUrl) {
      setErrorMsg('Demo Mode error: Upload or select an aerial image before running Demo Mode.');
      return;
    }
    const gpsResult = parseOptionalGps();
    if (!gpsResult.ok) return;

    const effectiveGpsSource: GpsSource = gpsResult.gps
      ? gpsSource === 'EXIF Metadata'
        ? 'EXIF Metadata'
        : 'Operator Supplied'
      : 'Not Supplied';

    try {
      onToggleDemoMode(true);
      setErrorMsg(null);
      setIsQuotaError(false);
      setActiveDetectionId(null);

      const demoAssessment = buildSimulatedDemoAssessment({
        imageUrl: previewDataUrl,
        fileName: fileName || 'uploaded-aerial-image.jpg',
        sectorLabel,
        disasterType,
        gps: gpsResult.gps,
        gpsSource: effectiveGpsSource,
        sourcePresetId,
      });

      setHasStagedUnanalyzedUpload(false);
      if (autoFallbackReason) {
        setAutoFallbackNotice(autoFallbackReason);
        setSuccessNotice(
          `Automatically switched to Demo Mode (${demoAssessment.detections.length} simulated sample detections, ${demoAssessment.recommendations.length} recommendations — not real Gemini AI).`
        );
      } else {
        setAutoFallbackNotice(null);
        setSuccessNotice(
          `Demo Mode assessment created using simulated sample data (${demoAssessment.detections.length} sample detections, ${demoAssessment.recommendations.length} recommendations — not real Gemini AI).`
        );
      }
      onAnalysisComplete(demoAssessment);
      requestAnimationFrame(() => {
        resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    } catch (demoErr) {
      const msg =
        demoErr instanceof Error
          ? demoErr.message
          : 'Unexpected error generating simulated demo data.';
      setSuccessNotice(null);
      setAutoFallbackNotice(null);
      setErrorMsg(`Demo Mode failed: ${msg}`);
    }
  };

  const runLiveGeminiAnalysis = async () => {
    if (isAnalyzing) return;
    if (!previewDataUrl) {
      setErrorMsg('Upload or select an aerial image before running Gemini analysis.');
      return;
    }

    const gpsResult = parseOptionalGps();
    if (!gpsResult.ok) return;
    const parsedGps = gpsResult.gps;

    setErrorMsg(null);
    setIsQuotaError(false);
    setAutoFallbackNotice(null);
    setSuccessNotice(null);
    setIsAnalyzing(true);
    setActiveDetectionId(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 50000);

    try {
      const res = await fetch('/api/analyze-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          imageDataUrl: previewDataUrl,
          fileName: fileName || 'uploaded-image.jpg',
          sectorLabel: sectorLabel.trim() || 'Operator Survey Sector',
          disasterContext: disasterType,
          gps: parsedGps,
        }),
      });

      const rawResponseText = await res.text();
      let payload: (ApiAnalyzeResponse & { error?: string; errorCode?: string }) | null = null;
      try {
        payload = JSON.parse(rawResponseText) as ApiAnalyzeResponse & {
          error?: string;
          errorCode?: string;
        };
      } catch {
        const failure = classifyGeminiApiFailure({
          status: res.ok ? 502 : res.status,
          serverMessage: res.ok
            ? 'Received an invalid non-JSON response from the analysis backend.'
            : `Analysis request failed (HTTP ${res.status}).`,
        });
        if (failure.shouldAutoSwitchToDemo) {
          setIsQuotaError(failure.isQuotaError);
          onGeminiQuotaError(failure.bannerMessage);
          runDemoFallbackOnStagedImage(failure.bannerMessage);
          return;
        }
        throw new Error(failure.bannerMessage);
      }

      if (!res.ok) {
        const failure = classifyGeminiApiFailure({
          status: res.status,
          errorCode: payload?.errorCode,
          serverMessage: payload?.error || `Analysis request failed (HTTP ${res.status}).`,
        });
        if (failure.shouldAutoSwitchToDemo) {
          setIsQuotaError(failure.isQuotaError);
          onGeminiQuotaError(failure.bannerMessage);
          runDemoFallbackOnStagedImage(failure.bannerMessage);
          return;
        }
        throw new Error(failure.bannerMessage);
      }

      if (!payload || !Array.isArray(payload.detections) || !Array.isArray(payload.recommendations)) {
        const failure = classifyGeminiApiFailure({
          status: 502,
          serverMessage: 'Gemini response was incomplete. Switched to Demo Mode with sample data.',
        });
        onGeminiQuotaError(failure.bannerMessage);
        runDemoFallbackOnStagedImage(failure.bannerMessage);
        return;
      }

      const assessmentId = `ai-${Date.now()}`;
      const effectiveGpsSource: GpsSource = parsedGps
        ? gpsSource === 'EXIF Metadata'
          ? 'EXIF Metadata'
          : 'Operator Supplied'
        : 'Not Supplied';
      const title = `${sectorLabel.trim() || fileName || 'Aerial Survey'} (AI Estimate)`;

      const detections: DetectionRecord[] = payload.detections.map((d, idx) => ({
        id: `${assessmentId}-${d.idSuffix || idx}`,
        assessmentId,
        assessmentTitle: title,
        objectClass: d.objectClass,
        damageSeverity: d.damageSeverity,
        bbox: d.bbox,
        timestamp: payload.analyzedAt,
        gps: payload.gps,
        gpsSource: effectiveGpsSource,
        origin: 'AI Estimate',
        isSimulated: false,
        confidenceNote: d.confidenceNote,
      }));

      const recommendations: RecommendationRecord[] = payload.recommendations.map((rec, idx) => ({
        id: `${assessmentId}-rec-${idx + 1}`,
        assessmentId,
        assessmentTitle: title,
        priority: rec.priority,
        title: rec.title,
        rationale: rec.rationale,
        suggestedUnit: rec.suggestedUnit,
        origin: 'AI Estimate',
        isSimulated: false,
        verificationStatus: 'Pending Review',
        createdAt: payload.analyzedAt,
      }));

      const newAssessment: AssessmentRecord = {
        id: assessmentId,
        title,
        sector: sectorLabel.trim() || 'Operator Survey Sector',
        disasterType,
        fileName: fileName || 'uploaded-aerial-image.jpg',
        imageUrl: previewDataUrl,
        timestamp: payload.analyzedAt,
        gps: payload.gps,
        gpsSource: effectiveGpsSource,
        origin: 'AI Estimate',
        isSimulated: false,
        modelUsed: payload.model,
        peopleCount: payload.peopleCount,
        buildingsCount: payload.buildingsCount,
        vehiclesCount: payload.vehiclesCount,
        floodExtentPercent: payload.floodExtentPercent,
        damageLevel: payload.damageLevel,
        affectedAreas: payload.affectedAreas,
        summary: payload.summary,
        detections,
        recommendations,
      };

      onGeminiQuotaError(null);
      setAutoFallbackNotice(null);
      setHasStagedUnanalyzedUpload(false);
      setSuccessNotice(
        `Gemini analysis complete (${detections.length} visual detections, ${recommendations.length} recommendations).`
      );
      onAnalysisComplete(newAssessment);

      requestAnimationFrame(() => {
        resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    } catch (err) {
      const failure = classifyGeminiApiFailure({ caughtError: err });
      if (failure.shouldAutoSwitchToDemo) {
        setIsQuotaError(failure.isQuotaError);
        onGeminiQuotaError(failure.bannerMessage);
        runDemoFallbackOnStagedImage(failure.bannerMessage);
        return;
      }
      setErrorMsg(failure.bannerMessage);
    } finally {
      window.clearTimeout(timeoutId);
      setIsAnalyzing(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (demoMode) {
      runDemoFallbackOnStagedImage();
    } else {
      void runLiveGeminiAnalysis();
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-800/80 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          Aerial Image Upload &amp; Assessment
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-400">
          Upload drone or aerial imagery to estimate visible people, buildings, vehicles, and flood
          damage via Gemini AI, or switch to Demo Mode to evaluate the workflow with clearly labeled
          simulated sample data when Gemini quota is unavailable.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Upload & Parameters Form */}
        <form
          onSubmit={handleFormSubmit}
          className="space-y-5 rounded-lg border border-slate-700/50 bg-[#101D34] p-6 xl:col-span-5"
        >
          {/* Mode Selector inside form */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Assessment Mode</span>
              <span className={`text-[11px] font-medium ${demoMode ? 'text-amber-300' : 'text-sky-300'}`}>
                {demoMode ? 'Simulated Demo Data' : 'Live Gemini AI'}
              </span>
            </div>
            <div
              role="group"
              aria-label="Image assessment mode"
              className="grid grid-cols-2 gap-1 rounded-lg border border-slate-700/80 bg-[#0B1528] p-1"
            >
              <button
                type="button"
                onClick={() => {
                  onToggleDemoMode(false);
                  setErrorMsg(null);
                  setIsQuotaError(false);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  !demoMode ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Live Gemini AI
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleDemoMode(true);
                  setErrorMsg(null);
                  setIsQuotaError(false);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  demoMode ? 'bg-amber-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Demo Mode (Simulated)
              </button>
            </div>
          </div>

          {demoMode && (
            <div className="rounded-md border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-100">
              Demo Mode produces clearly labeled <span className="font-semibold">Simulated Demo</span>{' '}
              sample detections using your uploaded image and coordinates. Sample outputs are never
              labeled as real Gemini AI results.
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-300">
              1. Disaster Image Source (JPEG, PNG, WebP)
            </label>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFileSelected(file);
              }}
              className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-600/80 bg-[#0B1528] px-4 py-6 text-center transition-colors hover:border-sky-500/70"
            >
              <Upload className="h-6 w-6 text-sky-400" />
              <p className="mt-2 text-sm font-medium text-slate-200">
                {fileName ? fileName : 'Drop aerial survey image here'}
              </p>
              <p className="mt-1 text-xs text-slate-400">Up to 20 MB · EXIF GPS auto-checked</p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileSelected(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 rounded-md border border-slate-600 bg-[#101D34] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                Choose image file
              </button>
            </div>
          </div>

          {/* Sample Preset Loader */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-400">
              Or stage a sample aerial scene:
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {SAMPLE_AERIAL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => void handleLoadSamplePreset(preset.id, true)}
                  className="rounded-md border border-slate-700/80 bg-[#0B1528] px-3 py-2 text-left text-xs text-slate-300 transition-colors hover:border-sky-500/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <div className="font-medium text-slate-100 truncate">{preset.label}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                    {preset.disasterType}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {exifNotice && (
            <div className="rounded-md border border-slate-700/70 bg-[#0B1528] px-3.5 py-2.5 text-xs text-slate-300">
              {exifNotice}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sector-label" className="block text-xs font-medium text-slate-300">
                Sector / Incident Label
              </label>
              <input
                id="sector-label"
                type="text"
                value={sectorLabel}
                onChange={(e) => setSectorLabel(e.target.value)}
                placeholder="e.g. Sector 4B East"
                className="mt-1.5 w-full rounded-md border border-slate-700 bg-[#0B1528] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="disaster-type" className="block text-xs font-medium text-slate-300">
                Disaster Context
              </label>
              <select
                id="disaster-type"
                value={disasterType}
                onChange={(e) => setDisasterType(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-700 bg-[#0B1528] px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              >
                <option value="Inland Flash Flood">Inland Flash Flood</option>
                <option value="Riverine Overflow">Riverine Overflow</option>
                <option value="Coastal Storm Surge">Coastal Storm Surge</option>
                <option value="Landslide / Washout">Landslide / Washout</option>
                <option value="Urban Structural Damage">Urban Structural Damage</option>
              </select>
            </div>
          </div>

          {/* Optional GPS Coordinates */}
          <div className="space-y-2 border-t border-slate-800/80 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Optional GPS Coordinates (Leave blank if unknown)
              </span>
              {(latInput || lngInput) && (
                <button
                  type="button"
                  onClick={() => {
                    setLatInput('');
                    setLngInput('');
                    setGpsSource('Not Supplied');
                  }}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Clear GPS
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="gps-lat" className="block text-[11px] text-slate-400">
                  Latitude (-90 to 90)
                </label>
                <input
                  id="gps-lat"
                  type="text"
                  inputMode="decimal"
                  value={latInput}
                  onChange={(e) => {
                    setLatInput(e.target.value);
                    setGpsSource(e.target.value.trim() ? 'Operator Supplied' : 'Not Supplied');
                  }}
                  placeholder="Not supplied"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B1528] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>
              <div>
                <label htmlFor="gps-lng" className="block text-[11px] text-slate-400">
                  Longitude (-180 to 180)
                </label>
                <input
                  id="gps-lng"
                  type="text"
                  inputMode="decimal"
                  value={lngInput}
                  onChange={(e) => {
                    setLngInput(e.target.value);
                    setGpsSource(e.target.value.trim() ? 'Operator Supplied' : 'Not Supplied');
                  }}
                  placeholder="Not supplied"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B1528] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="space-y-3 rounded-md border border-red-500/40 bg-red-950/40 px-3.5 py-3 text-xs text-red-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{errorMsg}</span>
              </div>
              {(isQuotaError || geminiQuotaMessage) && previewDataUrl && (
                <button
                  type="button"
                  onClick={() => runDemoFallbackOnStagedImage()}
                  className="inline-flex w-full items-center justify-center rounded-md border border-amber-500/60 bg-amber-600/20 px-3 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-600/30 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  Enable Demo Mode &amp; Run Simulated Sample Assessment
                </button>
              )}
            </div>
          )}

          {successNotice && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-md border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-3 text-xs text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{successNotice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isAnalyzing || !previewDataUrl}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              demoMode ? 'bg-amber-600 hover:bg-amber-500' : 'bg-sky-600 hover:bg-sky-500'
            }`}
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing aerial imagery with Gemini...
              </>
            ) : demoMode ? (
              'Run Simulated Demo Assessment'
            ) : (
              'Run Gemini Disaster Analysis'
            )}
          </button>

          {previewDataUrl && (
            <div className="space-y-1.5 pt-2">
              <span className="block text-xs font-medium text-slate-400">
                Staged Upload Preview
              </span>
              <div className="overflow-hidden rounded-md border border-slate-700/60 bg-[#08101E]">
                <img
                  src={previewDataUrl}
                  alt="Staged aerial image preview"
                  className="aspect-video w-full object-cover"
                />
              </div>
            </div>
          )}
        </form>

        {/* Active Assessment Inspector */}
        <div
          ref={resultSectionRef}
          className="space-y-6 rounded-lg border border-slate-700/50 bg-[#101D34] p-6 xl:col-span-7"
        >
          {autoFallbackNotice && !isAnalyzing && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-md border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-100"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-200">
                  Live Gemini AI Unavailable — Automatically Switched to Demo Mode
                </p>
                <p className="text-amber-100/85">{autoFallbackNotice}</p>
              </div>
            </div>
          )}

          {errorMsg && !isAnalyzing && (
            <div
              role="alert"
              className="space-y-3 rounded-md border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-100"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-red-200">
                    {isQuotaError
                      ? 'Gemini Quota Exhausted (429 RESOURCE_EXHAUSTED)'
                      : errorMsg.startsWith('Demo Mode')
                        ? 'Demo Mode Error'
                        : 'Assessment Error'}
                  </p>
                  <p className="text-red-100/90">{errorMsg}</p>
                </div>
              </div>
              {(isQuotaError || geminiQuotaMessage) && previewDataUrl && (
                <div className="flex flex-wrap items-center gap-3 pl-7">
                  <button
                    type="button"
                    onClick={() => runDemoFallbackOnStagedImage()}
                    className="rounded-md border border-amber-500/60 bg-amber-600/25 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-600/35 hover:text-white"
                  >
                    Switch to Demo Mode (Use Simulated Sample Data)
                  </button>
                </div>
              )}
            </div>
          )}

          {isAnalyzing ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
              <p className="text-base font-semibold text-white">
                Running Gemini Visual Assessment...
              </p>
              <p className="max-w-md text-xs text-slate-400">
                Sending staged image to the backend Gemini API to identify visible people,
                buildings, vehicles, flood damage, and response priorities. If Gemini is unavailable
                or returns 429, Demo Mode will activate automatically.
              </p>
            </div>
          ) : errorMsg && hasStagedUnanalyzedUpload ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center gap-3 text-center">
              <AlertTriangle className="h-8 w-8 text-red-400" />
              <p className="text-base font-semibold text-white">
                {errorMsg.startsWith('Demo Mode')
                  ? 'Demo Mode Could Not Run'
                  : 'Image Validation or Assessment Error'}
              </p>
              <p className="max-w-md text-xs text-slate-400">{errorMsg}</p>
            </div>
          ) : hasStagedUnanalyzedUpload && previewDataUrl ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center gap-4 text-center">
              <div className="w-full max-w-md overflow-hidden rounded-lg border border-slate-700/70 bg-[#08101E]">
                <img
                  src={previewDataUrl}
                  alt="Uploaded aerial image awaiting analysis"
                  className="aspect-video w-full object-cover"
                />
              </div>
              <div className="space-y-1">
                <p className="text-base font-semibold text-white">
                  {demoMode
                    ? 'Image Staged — Ready for Simulated Demo Assessment'
                    : 'Image Staged — Ready for Gemini Analysis'}
                </p>
                <p className="max-w-md text-xs text-slate-400">
                  {demoMode
                    ? 'Click "Run Simulated Demo Assessment" to populate simulated sample detections locally without calling Gemini API.'
                    : 'Click "Run Gemini Disaster Analysis" to inspect this image (auto-switches to Demo Mode if Gemini returns 429 or is unavailable).'}
                </p>
              </div>
            </div>
          ) : selectedAssessment ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span
                      className={`font-semibold ${
                        selectedAssessment.isSimulated ? 'text-amber-300' : 'text-sky-300'
                      }`}
                    >
                      {selectedAssessment.isSimulated
                        ? 'Simulated Demo Data — Not Real Gemini AI Detections'
                        : 'Gemini AI Visual Estimate — Requires Human Verification'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(selectedAssessment.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <h2 className="mt-1 text-lg font-semibold text-white">
                    {selectedAssessment.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedAssessment.gps && (
                    <button
                      type="button"
                      onClick={onOpenMap}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0B1528] px-3 py-1.5 text-xs font-medium text-sky-300 hover:border-sky-500/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Plot on Map
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenRecommendations}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0B1528] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Recommendations
                  </button>
                  <button
                    type="button"
                    onClick={onOpenReports}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0B1528] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Export CSV / GeoJSON
                  </button>
                </div>
              </div>

              <AnnotatedImageViewer
                imageUrl={selectedAssessment.imageUrl}
                alt={selectedAssessment.title}
                detections={selectedAssessment.detections}
                activeDetectionId={activeDetectionId}
                onSelectDetection={setActiveDetectionId}
              />

              {/* Visual Estimate Summary Grid */}
              <div className="grid grid-cols-2 gap-4 border-y border-slate-800/80 py-4 sm:grid-cols-5">
                <div>
                  <p className="text-xs text-slate-400">
                    {selectedAssessment.isSimulated ? 'Sample People' : 'Est. People'}
                  </p>
                  <p className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
                    {selectedAssessment.peopleCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">
                    {selectedAssessment.isSimulated ? 'Sample Buildings' : 'Est. Buildings'}
                  </p>
                  <p className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
                    {selectedAssessment.buildingsCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">
                    {selectedAssessment.isSimulated ? 'Sample Vehicles' : 'Est. Vehicles'}
                  </p>
                  <p className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
                    {selectedAssessment.vehiclesCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Flood Cover</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
                    {selectedAssessment.floodExtentPercent}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Damage Level</p>
                  <p className="mt-1 text-base font-semibold text-amber-300">
                    {selectedAssessment.damageLevel}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-300">
                  {selectedAssessment.isSimulated
                    ? 'Simulated Demo Summary (Not Real AI Output)'
                    : `Visual Assessment Summary (${selectedAssessment.origin})`}
                </h3>
                <p className="text-sm leading-relaxed text-slate-300">
                  {selectedAssessment.summary}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-400">
                  <span>
                    GPS:{' '}
                    <span className="font-mono text-slate-200 tabular-nums">
                      {selectedAssessment.gps
                        ? `${selectedAssessment.gps.lat.toFixed(6)}, ${selectedAssessment.gps.lng.toFixed(6)}`
                        : 'Not supplied'}
                    </span>
                  </span>
                  <span>
                    Source: <span className="text-slate-200">{selectedAssessment.gpsSource}</span>
                  </span>
                </div>
              </div>

              {/* Detections Quick List */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-300">
                  {selectedAssessment.isSimulated
                    ? `Simulated Sample Detections (${selectedAssessment.detections.length})`
                    : `Localized & Scene Detections (${selectedAssessment.detections.length})`}
                </h3>
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/70 rounded-md border border-slate-800/80 bg-[#0B1528]">
                  {selectedAssessment.detections.map((det) => (
                    <button
                      key={det.id}
                      type="button"
                      onClick={() =>
                        setActiveDetectionId((prev) => (prev === det.id ? null : det.id))
                      }
                      className={`flex w-full items-start justify-between gap-4 px-4 py-2.5 text-left text-xs transition-colors hover:bg-[#152542]/70 ${
                        activeDetectionId === det.id ? 'bg-[#152542]' : ''
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="font-medium text-slate-100">
                          {det.objectClass} · Severity: {det.damageSeverity}
                        </div>
                        <div className="text-slate-400">{det.confidenceNote}</div>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                        {det.bbox ? `[${det.bbox.join(', ')}]` : 'Scene-level'}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Direct Export Buttons Below Detection Results */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-800/80 bg-[#0B1528] px-4 py-3">
                  <span className="text-xs text-slate-400">
                    Export this assessment&apos;s detection records ({selectedAssessment.detections.length}{' '}
                    rows · {selectedAssessment.origin})
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={selectedAssessment.detections.length === 0}
                      onClick={() => {
                        const csv = buildDetectionsCsv(selectedAssessment.detections);
                        const stamp = new Date().toISOString().slice(0, 10);
                        triggerFileDownload(
                          csv,
                          `disasterai-${selectedAssessment.id}-${stamp}.csv`,
                          'text/csv;charset=utf-8;'
                        );
                        setSuccessNotice(
                          `Exported ${selectedAssessment.detections.length} detection records to CSV.`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      disabled={selectedAssessment.detections.length === 0}
                      onClick={() => {
                        const geo = buildDetectionsGeoJson(selectedAssessment.detections);
                        const stamp = new Date().toISOString().slice(0, 10);
                        triggerFileDownload(
                          geo.geojsonString,
                          `disasterai-${selectedAssessment.id}-${stamp}.geojson`,
                          'application/geo+json;charset=utf-8;'
                        );
                        setSuccessNotice(
                          `Exported GeoJSON (${geo.includedCount} geo-located features, ${geo.excludedCount} unlocated omitted).`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/70 bg-[#101D34] px-3 py-1.5 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-600 hover:text-white disabled:cursor-not-allowed disabled:border-slate-700 disabled:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      Export GeoJSON
                    </button>
                  </div>
                </div>
              </div>

              {/* Generated Recommendations Preview */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-sky-400" />
                  <h3 className="text-xs font-semibold text-slate-300">
                    {selectedAssessment.isSimulated
                      ? 'Simulated Demo Recommendations (Not Real AI Output)'
                      : 'Suggested Response Priorities (Requires Human Verification)'}
                  </h3>
                </div>
                <div className="space-y-2">
                  {selectedAssessment.recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-md border border-slate-800/80 bg-[#0B1528] p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-white">{rec.title}</span>
                        <span className="font-medium text-sky-300">
                          Priority: {rec.priority} · {rec.suggestedUnit}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-400">{rec.rationale}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full min-h-[360px] flex-col items-center justify-center text-center">
              <p className="text-sm font-medium text-slate-200">No assessment selected</p>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                Upload an aerial disaster image on the left or select an assessment from the
                Dashboard to inspect bounding boxes and estimates.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
