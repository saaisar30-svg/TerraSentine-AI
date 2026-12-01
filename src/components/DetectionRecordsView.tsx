import React, { useMemo, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { AssessmentRecord, DetectionRecord, ObjectClass } from '../types/disaster';

interface DetectionRecordsViewProps {
  assessments: AssessmentRecord[];
  onInspectAssessment: (assessmentId: string) => void;
  onOpenMapForAssessment: (assessmentId: string) => void;
}

const OBJECT_CLASSES: Array<'All' | ObjectClass> = [
  'All',
  'Person',
  'Building',
  'Vehicle',
  'Flooded Structure',
  'Blocked Road',
  'Rescue Craft',
];

export const DetectionRecordsView: React.FC<DetectionRecordsViewProps> = ({
  assessments,
  onInspectAssessment,
  onOpenMapForAssessment,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState<'All' | ObjectClass>('All');
  const [originFilter, setOriginFilter] = useState<'all' | 'ai' | 'simulated'>('all');
  const [gpsOnly, setGpsOnly] = useState(false);

  const allRecords: DetectionRecord[] = useMemo(
    () => assessments.flatMap((a) => a.detections),
    [assessments]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRecords.filter((rec) => {
      if (classFilter !== 'All' && rec.objectClass !== classFilter) return false;
      if (originFilter === 'ai' && rec.isSimulated) return false;
      if (originFilter === 'simulated' && !rec.isSimulated) return false;
      if (gpsOnly && !rec.gps) return false;
      if (!q) return true;
      return (
        rec.objectClass.toLowerCase().includes(q) ||
        rec.assessmentTitle.toLowerCase().includes(q) ||
        rec.confidenceNote.toLowerCase().includes(q) ||
        rec.id.toLowerCase().includes(q)
      );
    });
  }, [allRecords, searchQuery, classFilter, originFilter, gpsOnly]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800/80 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Detection Records</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-400">
          Structured object detections across aerial assessments. Bounding boxes are reported in
          normalized 0–1000 image coordinates when available; GPS coordinates appear only when
          supplied via EXIF metadata, operator entry, or clearly marked simulated demo scenes.
        </p>
      </div>

      {/* Filter Controls */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-700/50 bg-[#101D34] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by class, sector, ID, or observation..."
            aria-label="Search detection records"
            className="w-full rounded-md border border-slate-700 bg-[#0B1528] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by object class"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value as 'All' | ObjectClass)}
            className="rounded-md border border-slate-700 bg-[#0B1528] px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          >
            {OBJECT_CLASSES.map((cls) => (
              <option key={cls} value={cls}>
                Class: {cls}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by data origin"
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as 'all' | 'ai' | 'simulated')}
            className="rounded-md border border-slate-700 bg-[#0B1528] px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          >
            <option value="all">Origin: All</option>
            <option value="ai">Origin: AI Estimate Only</option>
            <option value="simulated">Origin: Simulated Demo Only</option>
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-700 bg-[#0B1528] px-3 py-2 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={gpsOnly}
              onChange={(e) => setGpsOnly(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900 text-sky-500 focus:ring-sky-500"
            />
            GPS supplied only
          </label>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-700/50 bg-[#101D34]">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-3 text-xs text-slate-400">
          <span className="font-mono tabular-nums">
            Showing {filteredRecords.length} of {allRecords.length} detection records
          </span>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No detection records match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/80 text-slate-400">
                  <th className="px-5 py-3 font-medium">Object Class</th>
                  <th className="px-4 py-3 font-medium">Damage</th>
                  <th className="px-4 py-3 font-medium">Bounding Box [ymin, xmin, ymax, xmax]</th>
                  <th className="px-4 py-3 font-medium">Timestamp (UTC)</th>
                  <th className="px-4 py-3 font-medium">GPS Coordinates</th>
                  <th className="px-4 py-3 font-medium">Origin &amp; Assessment</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredRecords.map((rec) => (
                  <tr key={rec.id} className="transition-colors hover:bg-[#152542]/70">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-100">{rec.objectClass}</div>
                      <div className="mt-0.5 max-w-xs truncate text-slate-400">
                        {rec.confidenceNote}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-200">{rec.damageSeverity}</td>
                    <td className="px-4 py-3 font-mono text-slate-300 tabular-nums">
                      {rec.bbox ? `[${rec.bbox.join(', ')}]` : 'Not localized'}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                      {new Date(rec.timestamp).toISOString().replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                      {rec.gps ? (
                        <div className="text-slate-200">
                          {rec.gps.lat.toFixed(5)}, {rec.gps.lng.toFixed(5)}
                          <div className="font-sans text-[11px] text-slate-400">
                            {rec.gpsSource}
                          </div>
                        </div>
                      ) : (
                        <span className="font-sans text-slate-500">Not supplied</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div
                        className={`font-medium ${
                          rec.isSimulated ? 'text-amber-300' : 'text-sky-300'
                        }`}
                      >
                        {rec.origin}
                      </div>
                      <div className="mt-0.5 max-w-[200px] truncate text-slate-400">
                        {rec.assessmentTitle}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onInspectAssessment(rec.assessmentId)}
                          className="rounded border border-slate-700 bg-[#0B1528] px-2.5 py-1 text-xs text-slate-200 hover:border-sky-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                        >
                          Inspect
                        </button>
                        {rec.gps && (
                          <button
                            type="button"
                            onClick={() => onOpenMapForAssessment(rec.assessmentId)}
                            aria-label={`View ${rec.assessmentTitle} on map`}
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0B1528] px-2.5 py-1 text-xs text-sky-300 hover:border-sky-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                          >
                            <MapPin className="h-3 w-3" />
                            Map
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
