import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileJson } from 'lucide-react';
import { AssessmentRecord, DataScopeFilter } from '../types/disaster';
import {
  buildDetectionsCsv,
  buildDetectionsGeoJson,
  triggerFileDownload,
} from '../utils/exporters';

interface ReportsViewProps {
  assessments: AssessmentRecord[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({ assessments }) => {
  const [scope, setScope] = useState<DataScopeFilter>('all');
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const scopedDetections = useMemo(() => {
    return assessments
      .filter((a) => {
        if (scope === 'ai') return !a.isSimulated;
        if (scope === 'simulated') return a.isSimulated;
        return true;
      })
      .flatMap((a) => a.detections);
  }, [assessments, scope]);

  const geoPreview = useMemo(() => buildDetectionsGeoJson(scopedDetections), [scopedDetections]);

  const handleDownloadCsv = () => {
    const csv = buildDetectionsCsv(scopedDetections);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(csv, `disasterai-detections-${stamp}.csv`, 'text/csv;charset=utf-8;');
    setExportStatus(`Exported ${scopedDetections.length} detection rows to CSV.`);
  };

  const handleDownloadGeoJson = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      geoPreview.geojsonString,
      `disasterai-detections-${stamp}.geojson`,
      'application/geo+json;charset=utf-8;'
    );
    setExportStatus(
      `Exported ${geoPreview.includedCount} geo-located features to GeoJSON (${geoPreview.excludedCount} unlocated records omitted).`
    );
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800/80 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          Assessment Reports &amp; Geospatial Export
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-400">
          Export detection records as RFC-4180 CSV spreadsheets or RFC-7946 GeoJSON feature
          collections. GeoJSON exports include only records with supplied or simulated GPS
          coordinates.
        </p>
      </div>

      {/* Export Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 rounded-lg border border-slate-700/50 bg-[#101D34] p-6">
          <h2 className="text-sm font-semibold text-white">1. Select Dataset Scope</h2>
          <div className="space-y-2">
            {(
              [
                { id: 'all', label: 'All Detection Records (AI + Simulated)' },
                { id: 'ai', label: 'Live Gemini AI Analyses Only' },
                { id: 'simulated', label: 'Simulated Demo Records Only' },
              ] as const
            ).map((opt) => (
              <label
                key={opt.id}
                className={`flex cursor-pointer items-center gap-3 rounded-md border px-3.5 py-2.5 text-xs transition-colors ${
                  scope === opt.id
                    ? 'border-sky-500 bg-[#152542] text-white'
                    : 'border-slate-800 bg-[#0B1528] text-slate-300 hover:border-slate-600'
                }`}
              >
                <input
                  type="radio"
                  name="export-scope"
                  checked={scope === opt.id}
                  onChange={() => setScope(opt.id)}
                  className="text-sky-500 focus:ring-sky-500"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>

          <div className="border-t border-slate-800/80 pt-4 text-xs text-slate-400 space-y-1">
            <div className="flex justify-between">
              <span>Total CSV rows ready</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {scopedDetections.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span>GeoJSON Point features (GPS present)</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {geoPreview.includedCount}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Unlocated records omitted from GeoJSON</span>
              <span className="font-mono text-slate-400 tabular-nums">
                {geoPreview.excludedCount}
              </span>
            </div>
          </div>
        </div>

        {/* CSV Export Card */}
        <div className="flex flex-col justify-between rounded-lg border border-slate-700/50 bg-[#101D34] p-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-sky-400">
              <FileSpreadsheet className="h-5 w-5" />
              <h2 className="text-base font-semibold text-white">CSV Tabular Report</h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Includes record ID, assessment origin (<code className="font-mono">AI Estimate</code>{' '}
              or <code className="font-mono">Simulated Demo</code>), object class, normalized
              bounding box, UTC timestamp, GPS coordinates (blank when not supplied), and visual
              notes.
            </p>
          </div>
          <button
            type="button"
            disabled={scopedDetections.length === 0}
            onClick={handleDownloadCsv}
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <Download className="h-4 w-4" />
            Download CSV ({scopedDetections.length} rows)
          </button>
        </div>

        {/* GeoJSON Export Card */}
        <div className="flex flex-col justify-between rounded-lg border border-slate-700/50 bg-[#101D34] p-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-sky-400">
              <FileJson className="h-5 w-5" />
              <h2 className="text-base font-semibold text-white">GeoJSON FeatureCollection</h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              GIS-ready GeoJSON using <code className="font-mono">[longitude, latitude]</code>{' '}
              Point geometry for QGIS, ArcGIS, or web mapping tools. Records lacking GPS coordinates
              are omitted rather than invented.
            </p>
          </div>
          <button
            type="button"
            disabled={geoPreview.includedCount === 0}
            onClick={handleDownloadGeoJson}
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg border border-sky-500/60 bg-[#0B1528] px-4 py-2.5 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-600 hover:text-white disabled:cursor-not-allowed disabled:border-slate-700 disabled:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <Download className="h-4 w-4" />
            Download GeoJSON ({geoPreview.includedCount} features)
          </button>
        </div>
      </div>

      {exportStatus && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200">
          {exportStatus}
        </div>
      )}

      {/* Preview */}
      <section className="rounded-lg border border-slate-700/50 bg-[#101D34]">
        <div className="border-b border-slate-800/80 px-6 py-3.5">
          <h2 className="text-sm font-semibold text-white">Export Preview (First 8 Records)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/80 text-slate-400">
                <th className="px-5 py-2.5 font-medium">ID</th>
                <th className="px-4 py-2.5 font-medium">Origin</th>
                <th className="px-4 py-2.5 font-medium">Object Class</th>
                <th className="px-4 py-2.5 font-medium">Bounding Box</th>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-5 py-2.5 font-medium">GPS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {scopedDetections.slice(0, 8).map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-2.5 text-slate-300">{r.id}</td>
                  <td className="px-4 py-2.5 font-sans text-slate-200">{r.origin}</td>
                  <td className="px-4 py-2.5 font-sans text-slate-100">{r.objectClass}</td>
                  <td className="px-4 py-2.5 text-slate-300">
                    {r.bbox ? `[${r.bbox.join(', ')}]` : 'N/A'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-400 tabular-nums">{r.timestamp}</td>
                  <td className="px-5 py-2.5 text-slate-300 tabular-nums">
                    {r.gps ? `${r.gps.lat.toFixed(5)}, ${r.gps.lng.toFixed(5)}` : 'Not supplied'}
                  </td>
                </tr>
              ))}
              {scopedDetections.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center font-sans text-slate-400">
                    No records in selected scope.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
