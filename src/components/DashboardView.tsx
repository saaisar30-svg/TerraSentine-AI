import React, { useState } from 'react';
import { ArrowRight, FileJson, FileSpreadsheet, MapPin, Upload } from 'lucide-react';
import {
  AppView,
  AssessmentRecord,
  DamageLevel,
  DataScopeFilter,
  ObjectClass,
} from '../types/disaster';
import {
  buildDetectionsCsv,
  buildDetectionsGeoJson,
  triggerFileDownload,
} from '../utils/exporters';

interface DashboardViewProps {
  assessments: AssessmentRecord[];
  scopeFilter: DataScopeFilter;
  onChangeScopeFilter: (scope: DataScopeFilter) => void;
  onNavigate: (view: AppView) => void;
  onInspectAssessment: (assessmentId: string) => void;
}

const DAMAGE_ORDER: Record<DamageLevel, number> = {
  Minimal: 1,
  Moderate: 2,
  Severe: 3,
  Critical: 4,
};

const DAMAGE_TEXT_CLASS: Record<DamageLevel, string> = {
  Minimal: 'text-emerald-400',
  Moderate: 'text-sky-400',
  Severe: 'text-amber-400',
  Critical: 'text-red-400',
};

const OBJECT_CLASSES: ObjectClass[] = [
  'Person',
  'Building',
  'Vehicle',
  'Flooded Structure',
  'Blocked Road',
  'Rescue Craft',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  assessments,
  scopeFilter,
  onChangeScopeFilter,
  onNavigate,
  onInspectAssessment,
}) => {
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const filtered = assessments.filter((item) => {
    if (scopeFilter === 'ai') return !item.isSimulated;
    if (scopeFilter === 'simulated') return item.isSimulated;
    return true;
  });

  const totalPeople = filtered.reduce((sum, a) => sum + a.peopleCount, 0);
  const totalBuildings = filtered.reduce((sum, a) => sum + a.buildingsCount, 0);
  const totalVehicles = filtered.reduce((sum, a) => sum + a.vehiclesCount, 0);
  const uniqueAreas = new Set(filtered.flatMap((a) => a.affectedAreas)).size;
  const avgFloodExtent =
    filtered.length > 0
      ? Math.round(filtered.reduce((sum, a) => sum + a.floodExtentPercent, 0) / filtered.length)
      : 0;

  const peakDamage: DamageLevel =
    filtered.length === 0
      ? 'Minimal'
      : filtered.reduce<DamageLevel>((highest, item) => {
          return DAMAGE_ORDER[item.damageLevel] > DAMAGE_ORDER[highest]
            ? item.damageLevel
            : highest;
        }, 'Minimal');

  const allDetections = filtered.flatMap((a) => a.detections);
  const classCounts = OBJECT_CLASSES.map((cls) => ({
    label: cls,
    count: allDetections.filter((d) => d.objectClass === cls).length,
  }));
  const maxClassCount = Math.max(1, ...classCounts.map((c) => c.count));

  const aiCount = assessments.filter((a) => !a.isSimulated).length;
  const simCount = assessments.filter((a) => a.isSimulated).length;
  const geoExportSummary = buildDetectionsGeoJson(allDetections);

  const handleExportCsv = () => {
    const csv = buildDetectionsCsv(allDetections);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(csv, `disasterai-detections-${stamp}.csv`, 'text/csv;charset=utf-8;');
    setExportFeedback(
      `Downloaded disasterai-detections-${stamp}.csv (${allDetections.length} detection records).`
    );
  };

  const handleExportGeoJson = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      geoExportSummary.geojsonString,
      `disasterai-detections-${stamp}.geojson`,
      'application/geo+json;charset=utf-8;'
    );
    setExportFeedback(
      `Downloaded disasterai-detections-${stamp}.geojson (${geoExportSummary.includedCount} geo-located features, ${geoExportSummary.excludedCount} unlocated omitted).`
    );
  };

  return (
    <div className="space-y-8">
      {/* Header & Data Scope Filter */}
      <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Operational Assessment Overview
          </h1>
          <p className="max-w-2xl text-sm text-slate-400">
            Aggregated counts combine visual AI estimates and clearly marked simulated demo surveys.
            All automated counts and damage levels require human verification prior to dispatch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Filter assessments by source"
            className="inline-flex items-center rounded-lg border border-slate-700/70 bg-[#0B1528] p-1"
          >
            <button
              type="button"
              onClick={() => onChangeScopeFilter('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                scopeFilter === 'all'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              All ({assessments.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeScopeFilter('ai')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                scopeFilter === 'ai'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              AI Estimates ({aiCount})
            </button>
            <button
              type="button"
              onClick={() => onChangeScopeFilter('simulated')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                scopeFilter === 'simulated'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Simulated Demo ({simCount})
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('analyze')}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Analyze Aerial Image
          </button>
        </div>
      </div>

      {/* 5-Metric KPI Strip */}
      <section aria-label="Assessment key metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-lg border border-slate-700/50 bg-[#101D34] p-5">
            <p className="text-xs font-medium text-slate-400">Detected People</p>
            <p className="mt-2 font-mono text-3xl font-semibold text-white tabular-nums">
              {totalPeople}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">Visual estimate across {filtered.length} scenes</p>
          </div>

          <div className="rounded-lg border border-slate-700/50 bg-[#101D34] p-5">
            <p className="text-xs font-medium text-slate-400">Detected Buildings</p>
            <p className="mt-2 font-mono text-3xl font-semibold text-white tabular-nums">
              {totalBuildings}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">Structures within survey frames</p>
          </div>

          <div className="rounded-lg border border-slate-700/50 bg-[#101D34] p-5">
            <p className="text-xs font-medium text-slate-400">Detected Vehicles</p>
            <p className="mt-2 font-mono text-3xl font-semibold text-white tabular-nums">
              {totalVehicles}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">Cars, trucks &amp; transit units</p>
          </div>

          <div className="rounded-lg border border-slate-700/50 bg-[#101D34] p-5">
            <p className="text-xs font-medium text-slate-400">Affected Areas</p>
            <p className="mt-2 font-mono text-3xl font-semibold text-white tabular-nums">
              {uniqueAreas}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">Avg {avgFloodExtent}% surface flood cover</p>
          </div>

          <div className="rounded-lg border border-slate-700/50 bg-[#101D34] p-5">
            <p className="text-xs font-medium text-slate-400">Peak Damage Level</p>
            <p className={`mt-2 text-2xl font-semibold ${DAMAGE_TEXT_CLASS[peakDamage]}`}>
              {filtered.length === 0 ? 'No Data' : peakDamage}
            </p>
            <p className="mt-2 text-xs text-slate-400">Requires field confirmation</p>
          </div>
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-700/50 bg-[#101D34] p-10 text-center">
          <h2 className="text-base font-semibold text-white">No live AI analyses recorded yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
            Switch to All Records to view simulated demo surveys, or upload an aerial disaster image
            to generate a live Gemini AI visual assessment.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('analyze')}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            Upload Disaster Image
          </button>
        </div>
      ) : (
        <>
          {/* Charts Section */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Object Class Breakdown Chart */}
            <section className="rounded-lg border border-slate-700/50 bg-[#101D34] p-6">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Detection Records by Object Class
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Localized instances recorded across active view
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {allDetections.length} records
                </span>
              </div>

              <div className="mt-6 space-y-4">
                {classCounts.map((entry) => {
                  const pct = Math.round((entry.count / maxClassCount) * 100);
                  return (
                    <div key={entry.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200">{entry.label}</span>
                        <span className="font-mono text-slate-300 tabular-nums">
                          {entry.count}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[#08101E]">
                        <div
                          className="h-full bg-sky-500 transition-all duration-300"
                          style={{ width: `${entry.count === 0 ? 0 : Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Flood Extent & Damage by Sector Chart */}
            <section className="rounded-lg border border-slate-700/50 bg-[#101D34] p-6">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Estimated Flood Extent &amp; Damage Severity
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Visual surface water coverage per surveyed sector
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('map')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
                >
                  Open Map
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-6 space-y-4">
                {filtered.slice(0, 5).map((item) => {
                  const barColor =
                    item.damageLevel === 'Critical'
                      ? 'bg-red-500'
                      : item.damageLevel === 'Severe'
                        ? 'bg-amber-500'
                        : item.damageLevel === 'Moderate'
                          ? 'bg-sky-500'
                          : 'bg-emerald-500';
                  return (
                    <div key={item.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="truncate font-medium text-slate-200">{item.sector}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={DAMAGE_TEXT_CLASS[item.damageLevel]}>
                            {item.damageLevel}
                          </span>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono text-slate-300 tabular-nums">
                            {item.floodExtentPercent}%
                          </span>
                        </div>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[#08101E]">
                        <div
                          className={`h-full ${barColor} transition-all duration-300`}
                          style={{ width: `${Math.max(4, item.floodExtentPercent)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Recent Assessments Table */}
          <section className="rounded-lg border border-slate-700/50 bg-[#101D34]">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-white">Aerial Survey Assessments</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Select an assessment to inspect bounding boxes, detection records, and guidance
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('detections')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
              >
                View all detections
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                    <th className="px-6 py-3">Assessment &amp; Origin</th>
                    <th className="px-4 py-3">Damage</th>
                    <th className="px-4 py-3 text-right">People</th>
                    <th className="px-4 py-3 text-right">Buildings</th>
                    <th className="px-4 py-3 text-right">Vehicles</th>
                    <th className="px-4 py-3">GPS Coordinates</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filtered.map((item) => (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[#152542]/70"
                    >
                      <td className="px-6 py-3.5">
                        <div className="font-medium text-slate-100">{item.title}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className={item.isSimulated ? 'text-amber-300' : 'text-sky-300'}>
                            {item.origin}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.disasterType}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {new Date(item.timestamp).toLocaleString()}
                          </span>
                        </div>
                      </td>
                      <td className={`px-4 py-3.5 text-xs font-semibold ${DAMAGE_TEXT_CLASS[item.damageLevel]}`}>
                        {item.damageLevel}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-200 tabular-nums">
                        {item.peopleCount}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-200 tabular-nums">
                        {item.buildingsCount}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-200 tabular-nums">
                        {item.vehiclesCount}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-300 tabular-nums">
                        {item.gps ? (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-sky-400" />
                            {item.gps.lat.toFixed(4)}, {item.gps.lng.toFixed(4)}
                          </span>
                        ) : (
                          <span className="text-slate-500">Not supplied</span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectAssessment(item.id)}
                          className="rounded-md border border-slate-700/80 bg-[#0B1528] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Export Controls Below Detection Results */}
            <div className="flex flex-col gap-3 border-t border-slate-800/80 bg-[#0B1528]/60 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5 text-xs text-slate-400">
                <p className="font-medium text-slate-200">
                  Export Current Detection Records ({allDetections.length} rows ·{' '}
                  {geoExportSummary.includedCount} GPS-located GeoJSON features)
                </p>
                {exportFeedback && (
                  <p role="status" className="text-emerald-300">
                    {exportFeedback}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={allDetections.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportGeoJson}
                  disabled={allDetections.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg border border-sky-500/70 bg-[#0B1528] px-4 py-2 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-600 hover:text-white disabled:cursor-not-allowed disabled:border-slate-700 disabled:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
                >
                  <FileJson className="h-4 w-4" />
                  Export GeoJSON
                </button>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
