import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Film, Info, Loader2, Upload } from 'lucide-react';
import {
  AssessmentRecord,
  DamageLevel,
  DetectionRecord,
  NormalizedBbox,
  ObjectClass,
  RecommendationPriority,
  RecommendationRecord,
} from '../types/disaster';
import {
  buildSimulatedDemoAssessment,
  classifyGeminiApiFailure,
} from '../utils/demoFallback';

interface VideoAnalysisViewProps {
  demoMode: boolean;
  onToggleDemoMode: (enabled: boolean) => void;
  onGeminiQuotaError: (message: string | null) => void;
  onFrameAnalyzed: (assessment: AssessmentRecord) => void;
}

interface VideoMeta {
  name: string;
  sizeMb: string;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

export const VideoAnalysisView: React.FC<VideoAnalysisViewProps> = ({
  demoMode,
  onToggleDemoMode,
  onGeminiQuotaError,
  onFrameAnalyzed,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<VideoMeta | null>(null);
  const [sectorLabel, setSectorLabel] = useState<string>('');
  const [isAnalyzingFrame, setIsAnalyzingFrame] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isQuotaError, setIsQuotaError] = useState(false);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const handleVideoSelected = (file: File) => {
    setErrorMsg(null);
    setIsQuotaError(false);
    if (!file.type.startsWith('video/')) {
      setErrorMsg('Please select a valid video file (MP4, WebM, or MOV).');
      return;
    }
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setVideoMeta({
      name: file.name,
      sizeMb: (file.size / (1024 * 1024)).toFixed(2),
      durationSec: null,
      width: null,
      height: null,
    });
    if (!sectorLabel) {
      setSectorLabel(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const captureCurrentVideoFrame = (): { frameDataUrl: string; timestampSec: string } => {
    const videoEl = videoRef.current;
    if (!videoEl || !videoMeta || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
      throw new Error('Wait for the video frame to load before capturing.');
    }
    const canvas = document.createElement('canvas');
    const maxWidth = 1280;
    const scale = Math.min(1, maxWidth / videoEl.videoWidth);
    canvas.width = Math.round(videoEl.videoWidth * scale);
    canvas.height = Math.round(videoEl.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to initialize canvas frame capture.');

    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    return {
      frameDataUrl: canvas.toDataURL('image/jpeg', 0.9),
      timestampSec: videoEl.currentTime.toFixed(1),
    };
  };

  const runDemoFrameFallback = () => {
    try {
      setErrorMsg(null);
      setIsQuotaError(false);
      onToggleDemoMode(true);
      const { frameDataUrl, timestampSec } = captureCurrentVideoFrame();
      const demoAssessment = buildSimulatedDemoAssessment({
        imageUrl: frameDataUrl,
        fileName: `${videoMeta?.name || 'video'} (${timestampSec}s)`,
        sectorLabel: `${sectorLabel.trim() || videoMeta?.name || 'UAV Video'} · Frame ${timestampSec}s`,
        disasterType: 'UAV Video Keyframe (Demo Mode)',
        gps: null,
        gpsSource: 'Not Supplied',
      });
      onFrameAnalyzed(demoAssessment);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to capture video frame.';
      setErrorMsg(`Demo Mode failed: ${msg}`);
    }
  };

  const handleCaptureAndAnalyzeFrame = async () => {
    if (demoMode) {
      runDemoFrameFallback();
      return;
    }

    setErrorMsg(null);
    setIsQuotaError(false);
    setIsAnalyzingFrame(true);

    try {
      const { frameDataUrl, timestampSec } = captureCurrentVideoFrame();

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 50000);
      let payload: {
        error?: string;
        errorCode?: string;
        model: string;
        analyzedAt: string;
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
      };

      try {
        const res = await fetch('/api/analyze-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            imageDataUrl: frameDataUrl,
            fileName: `${videoMeta!.name} @ ${timestampSec}s`,
            sectorLabel: `${sectorLabel.trim() || videoMeta!.name} (Frame ${timestampSec}s)`,
            disasterContext: 'UAV Video Keyframe Assessment',
            gps: null,
          }),
        });

        const rawText = await res.text();
        try {
          payload = JSON.parse(rawText);
        } catch {
          const failure = classifyGeminiApiFailure({
            status: res.ok ? 502 : res.status,
            serverMessage: res.ok
              ? 'Received an invalid non-JSON response from the analysis backend.'
              : `Frame analysis failed (HTTP ${res.status}).`,
          });
          if (failure.shouldAutoSwitchToDemo) {
            setIsQuotaError(failure.isQuotaError);
            onGeminiQuotaError(failure.bannerMessage);
            runDemoFrameFallback();
            return;
          }
          throw new Error(failure.bannerMessage);
        }

        if (!res.ok) {
          const failure = classifyGeminiApiFailure({
            status: res.status,
            errorCode: payload.errorCode,
            serverMessage: payload.error || `Frame analysis failed (HTTP ${res.status}).`,
          });
          if (failure.shouldAutoSwitchToDemo) {
            setIsQuotaError(failure.isQuotaError);
            onGeminiQuotaError(failure.bannerMessage);
            runDemoFrameFallback();
            return;
          }
          throw new Error(failure.bannerMessage);
        }
      } finally {
        window.clearTimeout(timeoutId);
      }

      const assessmentId = `vid-frame-${Date.now()}`;
      const title = `${sectorLabel.trim() || videoMeta!.name} · Frame ${timestampSec}s (AI Estimate)`;

      const detections: DetectionRecord[] = payload.detections.map((d, idx) => ({
        id: `${assessmentId}-${d.idSuffix || idx}`,
        assessmentId,
        assessmentTitle: title,
        objectClass: d.objectClass,
        damageSeverity: d.damageSeverity,
        bbox: d.bbox,
        timestamp: payload.analyzedAt,
        gps: null,
        gpsSource: 'Not Supplied',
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

      const assessment: AssessmentRecord = {
        id: assessmentId,
        title,
        sector: `${sectorLabel.trim() || 'UAV Video'} · Frame ${timestampSec}s`,
        disasterType: 'UAV Video Keyframe',
        fileName: `${videoMeta!.name} (${timestampSec}s)`,
        imageUrl: frameDataUrl,
        timestamp: payload.analyzedAt,
        gps: null,
        gpsSource: 'Not Supplied',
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
      onFrameAnalyzed(assessment);
    } catch (err) {
      const failure = classifyGeminiApiFailure({ caughtError: err });
      if (failure.shouldAutoSwitchToDemo) {
        setIsQuotaError(failure.isQuotaError);
        onGeminiQuotaError(failure.bannerMessage);
        runDemoFrameFallback();
        return;
      }
      setErrorMsg(failure.bannerMessage);
    } finally {
      setIsAnalyzingFrame(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800/80 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          Aerial Video Upload &amp; Keyframe Assessment
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-400">
          Load drone or helicopter survey footage to scrub and capture individual frames for Gemini
          analysis or Demo Mode simulated inspection. Continuous multi-frame tracking features are
          separated below as demo placeholders.
        </p>
      </div>

      {/* Capability Boundary Legend */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-sky-500/40 bg-[#101D34] p-4 text-xs">
          <p className="font-semibold text-sky-300">Implemented Capabilities</p>
          <p className="mt-1 text-slate-300">
            Local MP4/WebM/MOV playback, resolution &amp; duration inspection, and real-time single
            keyframe capture sent to Gemini image analysis (or Demo Mode fallback when quota is
            unavailable).
          </p>
        </div>
        <div className="rounded-lg border border-amber-500/40 bg-[#101D34] p-4 text-xs">
          <p className="font-semibold text-amber-300">Demo Placeholders (Not Implemented)</p>
          <p className="mt-1 text-slate-300">
            Continuous multi-object video tracking, automated SRT/KLV drone telemetry sync, and
            live RTSP stream ingestion are shown as prototype roadmap placeholders only.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Implemented Video Upload & Keyframe Capture */}
        <section className="space-y-5 rounded-lg border border-slate-700/50 bg-[#101D34] p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">
              Video Player &amp; Keyframe Capture (Working Feature)
            </h2>
            {videoMeta && (
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {videoMeta.sizeMb} MB
                {videoMeta.width && videoMeta.height
                  ? ` · ${videoMeta.width}×${videoMeta.height}`
                  : ''}
                {videoMeta.durationSec ? ` · ${videoMeta.durationSec.toFixed(1)}s` : ''}
              </span>
            )}
          </div>

          {!videoUrl ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) handleVideoSelected(file);
              }}
              className="flex min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-600/80 bg-[#0B1528] p-6 text-center"
            >
              <Film className="h-8 w-8 text-sky-400" />
              <p className="mt-3 text-sm font-medium text-slate-200">
                Drop drone survey video here (MP4, WebM, MOV)
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Playback stays local in your browser; only captured keyframes are analyzed.
              </p>
              <input
                ref={inputRef}
                type="file"
                accept="video/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleVideoSelected(file);
                }}
              />
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <Upload className="h-3.5 w-3.5" />
                Select video file
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-lg border border-slate-700/70 bg-black">
                <video
                  ref={videoRef}
                  src={videoUrl}
                  controls
                  onLoadedMetadata={(e) => {
                    const el = e.currentTarget;
                    setVideoMeta((prev) =>
                      prev
                        ? {
                            ...prev,
                            durationSec: el.duration,
                            width: el.videoWidth,
                            height: el.videoHeight,
                          }
                        : prev
                    );
                  }}
                  className="aspect-video w-full"
                />
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="video-sector" className="block text-xs font-medium text-slate-300">
                    Sector / Flight Label
                  </label>
                  <input
                    id="video-sector"
                    type="text"
                    value={sectorLabel}
                    onChange={(e) => setSectorLabel(e.target.value)}
                    placeholder="e.g. UAV Flight 09"
                    className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B1528] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={isAnalyzingFrame}
                  onClick={() => void handleCaptureAndAnalyzeFrame()}
                  className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors disabled:bg-slate-700 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0 ${
                    demoMode ? 'bg-amber-600 hover:bg-amber-500' : 'bg-sky-600 hover:bg-sky-500'
                  }`}
                >
                  {isAnalyzingFrame ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Analyzing frame...
                    </>
                  ) : demoMode ? (
                    <>
                      <Camera className="h-3.5 w-3.5" />
                      Capture Frame (Demo Mode)
                    </>
                  ) : (
                    <>
                      <Camera className="h-3.5 w-3.5" />
                      Capture Frame &amp; Analyze with Gemini
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="rounded-lg border border-slate-700 bg-[#0B1528] px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 whitespace-nowrap shrink-0"
                >
                  Replace Video
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  accept="video/*"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleVideoSelected(file);
                  }}
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="space-y-2.5 rounded-md border border-red-500/40 bg-red-950/40 px-3.5 py-3 text-xs text-red-200"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <span>{errorMsg}</span>
                  </div>
                  {isQuotaError && (
                    <button
                      type="button"
                      onClick={() => runDemoFrameFallback()}
                      className="rounded-md border border-amber-500/60 bg-amber-600/25 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-600/35 hover:text-white"
                    >
                      Enable Demo Mode &amp; Capture Frame with Simulated Data
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Demo Placeholders Section */}
        <section className="space-y-4 rounded-lg border border-slate-700/50 bg-[#101D34] p-6 xl:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">
              Continuous Video Pipeline (Demo Placeholder)
            </h2>
            <span className="text-xs font-semibold text-amber-300">Not Implemented</span>
          </div>

          <div className="flex items-start gap-2.5 rounded-md border border-slate-700/80 bg-[#0B1528] p-3.5 text-xs text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              The controls below illustrate planned multi-frame video capabilities for emergency
              aviation teams. They represent static prototype specifications rather than live
              processing pipelines.
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="rounded-md border border-slate-800 bg-[#0B1528] p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  Multi-Frame Object Tracking (ByteTrack / Re-ID)
                </span>
                <span className="text-amber-300">Demo Placeholder</span>
              </div>
              <p className="mt-1.5 text-slate-400">
                Planned: Deduplicate stranded vehicles and rescue craft counts across continuous
                flight paths so moving objects are not double-counted across frames.
              </p>
            </div>

            <div className="rounded-md border border-slate-800 bg-[#0B1528] p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  SRT / MISB KLV Drone Telemetry Sync
                </span>
                <span className="text-amber-300">Demo Placeholder</span>
              </div>
              <p className="mt-1.5 text-slate-400">
                Planned: Automatically bind per-second gimbal pitch, altitude, and GPS coordinates
                from UAV sidecar subtitle files to every analyzed frame.
              </p>
            </div>

            <div className="rounded-md border border-slate-800 bg-[#0B1528] p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  Live RTSP / WebRTC Downlink Ingestion
                </span>
                <span className="text-amber-300">Demo Placeholder</span>
              </div>
              <p className="mt-1.5 text-slate-400">
                Planned: Periodic keyframe sampling from live responder drone downlinks into the
                dashboard map.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
