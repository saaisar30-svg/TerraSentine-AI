/// <reference types="google.maps" />
import React, { useEffect, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, MapPin } from 'lucide-react';
import { AssessmentRecord } from '../types/disaster';

interface DisasterMapViewProps {
  assessments: AssessmentRecord[];
  focusedAssessmentId: string | null;
  onFocusAssessment: (id: string | null) => void;
  onInspectAssessment: (id: string) => void;
}

const PIN_STYLE_BY_DAMAGE: Record<
  AssessmentRecord['damageLevel'],
  { bg: string; border: string; glyph: string }
> = {
  Critical: { bg: '#DC2626', border: '#7F1D1D', glyph: '#FFFFFF' },
  Severe: { bg: '#D97706', border: '#78350F', glyph: '#FFFFFF' },
  Moderate: { bg: '#0284C7', border: '#0C4A6E', glyph: '#FFFFFF' },
  Minimal: { bg: '#16A34A', border: '#14532D', glyph: '#FFFFFF' },
};

interface MarkerWithInfoProps {
  assessment: AssessmentRecord;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
  onInspect: () => void;
}

const AssessmentMarker: React.FC<MarkerWithInfoProps> = ({
  assessment,
  isSelected,
  onSelect,
  onClose,
  onInspect,
}) => {
  const [markerRef, markerInstance] = useAdvancedMarkerRef();

  if (!assessment.gps) return null;
  const palette = PIN_STYLE_BY_DAMAGE[assessment.damageLevel];

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={assessment.gps}
        title={assessment.title}
        onClick={onSelect}
      >
        <Pin
          background={palette.bg}
          borderColor={palette.border}
          glyphColor={palette.glyph}
          scale={isSelected ? 1.25 : 1.05}
        />
      </AdvancedMarker>

      {isSelected && markerInstance && (
        <InfoWindow anchor={markerInstance} onCloseClick={onClose} maxWidth={290}>
          <div className="space-y-2 p-1 text-slate-900">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              {assessment.isSimulated ? 'Simulated Demo Coordinates' : 'Supplied GPS Coordinates'}
            </div>
            <h3 className="text-sm font-bold leading-snug text-slate-950">{assessment.title}</h3>
            <div className="text-xs text-slate-700">
              Damage: <span className="font-semibold">{assessment.damageLevel}</span> · Flood:{' '}
              <span className="font-mono font-semibold">{assessment.floodExtentPercent}%</span>
            </div>
            <div className="font-mono text-[11px] text-slate-600">
              {assessment.gps.lat.toFixed(5)}, {assessment.gps.lng.toFixed(5)}
            </div>
            <div className="text-xs text-slate-700">
              People: {assessment.peopleCount} · Buildings: {assessment.buildingsCount} · Vehicles:{' '}
              {assessment.vehiclesCount}
            </div>
            <button
              type="button"
              onClick={onInspect}
              className="mt-1 inline-flex w-full items-center justify-center rounded bg-sky-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-800"
            >
              Inspect Aerial Assessment
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

const CameraController: React.FC<{
  target: AssessmentRecord | null;
  located: AssessmentRecord[];
}> = ({ target, located }) => {
  const map = useMap();
  const coreLib = useMapsLibrary('core');

  useEffect(() => {
    if (!map) return;
    if (target && target.gps) {
      map.panTo(target.gps);
      map.setZoom(14);
      return;
    }
    if (located.length > 1 && coreLib?.LatLngBounds) {
      const bounds = new coreLib.LatLngBounds();
      located.forEach((item) => {
        if (item.gps) bounds.extend(item.gps);
      });
      map.fitBounds(bounds, 64);
    } else if (located.length === 1 && located[0].gps) {
      map.panTo(located[0].gps);
      map.setZoom(13);
    }
  }, [map, coreLib, target, located]);

  return null;
};

const MapStatusBanner: React.FC = () => {
  const status = useApiLoadingStatus();
  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div
        role="alert"
        className="flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-xs text-amber-200"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <span>
          Google Maps failed to authenticate or load. Verify your Google Maps API key restrictions
          and billing status.
        </span>
      </div>
    );
  }
  return null;
};

export const DisasterMapView: React.FC<DisasterMapViewProps> = ({
  assessments,
  focusedAssessmentId,
  onFocusAssessment,
  onInspectAssessment,
}) => {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [mapTypeId, setMapTypeId] = useState<'hybrid' | 'roadmap' | 'satellite' | 'terrain'>(
    'hybrid'
  );

  const locatedAssessments = assessments.filter((a) => a.gps !== null);
  const unlocatedAssessments = assessments.filter((a) => a.gps === null);
  const selectedAssessment =
    locatedAssessments.find((a) => a.id === focusedAssessmentId) ?? null;

  const initialCenter = selectedAssessment?.gps ??
    locatedAssessments[0]?.gps ?? { lat: 29.7604, lng: -95.3698 };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Disaster Operations Map
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
            Plots only assessments with supplied GPS metadata, operator-entered coordinates, or
            clearly marked simulated demo locations. Unlocated images appear separately below.
          </p>
        </div>

        <div
          role="group"
          aria-label="Map layer type"
          className="inline-flex items-center rounded-lg border border-slate-700/70 bg-[#0B1528] p-1 self-start"
        >
          {(['hybrid', 'roadmap', 'satellite', 'terrain'] as const).map((layer) => (
            <button
              key={layer}
              type="button"
              onClick={() => setMapTypeId(layer)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                mapTypeId === layer
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {layer}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Map Viewport */}
        <div className="space-y-3 xl:col-span-8">
          {!mapsApiKey ? (
            <div className="flex h-[520px] flex-col items-center justify-center rounded-lg border border-slate-700/60 bg-[#101D34] p-8 text-center">
              <AlertTriangle className="h-8 w-8 text-amber-400" />
              <h2 className="mt-3 text-base font-semibold text-white">
                Google Maps API Key Not Configured
              </h2>
              <p className="mt-1.5 max-w-md text-xs text-slate-400">
                Set <code className="font-mono text-slate-200">VITE_GOOGLE_MAPS_API_KEY</code> in
                your environment secrets to render the interactive Google Map.
              </p>
            </div>
          ) : (
            <APIProvider apiKey={mapsApiKey} libraries={['marker']} language="en" region="US">
              <MapStatusBanner />
              <div className="h-[520px] w-full overflow-hidden rounded-lg border border-slate-700/60 bg-[#0B1528]">
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={initialCenter}
                  defaultZoom={5}
                  mapTypeId={mapTypeId}
                  gestureHandling="greedy"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                >
                  <CameraController
                    target={selectedAssessment}
                    located={locatedAssessments}
                  />
                  {locatedAssessments.map((item) => (
                    <AssessmentMarker
                      key={item.id}
                      assessment={item}
                      isSelected={focusedAssessmentId === item.id}
                      onSelect={() => onFocusAssessment(item.id)}
                      onClose={() => onFocusAssessment(null)}
                      onInspect={() => onInspectAssessment(item.id)}
                    />
                  ))}
                </GoogleMap>
              </div>
            </APIProvider>
          )}
        </div>

        {/* Located & Unlocated Coordinates Directory */}
        <div className="space-y-5 xl:col-span-4">
          <section className="rounded-lg border border-slate-700/50 bg-[#101D34] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Plotted Coordinates ({locatedAssessments.length})
              </h2>
              {focusedAssessmentId && (
                <button
                  type="button"
                  onClick={() => onFocusAssessment(null)}
                  className="text-xs text-sky-400 hover:text-sky-300"
                >
                  Fit all pins
                </button>
              )}
            </div>

            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
              {locatedAssessments.map((item) => {
                const active = focusedAssessmentId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onFocusAssessment(item.id)}
                    className={`w-full rounded-md border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      active
                        ? 'border-sky-500 bg-[#152542]'
                        : 'border-slate-800 bg-[#0B1528] hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-white">
                        {item.sector}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          item.isSimulated ? 'text-amber-300' : 'text-sky-300'
                        }`}
                      >
                        {item.gpsSource}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                      <MapPin className="h-3 w-3 text-sky-400" />
                      {item.gps!.lat.toFixed(5)}, {item.gps!.lng.toFixed(5)}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Damage: {item.damageLevel} · People est: {item.peopleCount}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-lg border border-slate-700/50 bg-[#101D34] p-5">
            <h2 className="text-sm font-semibold text-white">
              Unlocated Imagery — No GPS Supplied ({unlocatedAssessments.length})
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              These assessments had no EXIF or manual GPS coordinates and are excluded from map
              plotting rather than guessing locations.
            </p>
            {unlocatedAssessments.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">All active assessments include GPS data.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {unlocatedAssessments.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-md border border-slate-800 bg-[#0B1528] px-3 py-2 text-xs"
                  >
                    <span className="truncate text-slate-200">{item.title}</span>
                    <button
                      type="button"
                      onClick={() => onInspectAssessment(item.id)}
                      className="text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0"
                    >
                      Inspect
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
