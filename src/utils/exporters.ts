import { DetectionRecord } from '../types/disaster';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildDetectionsCsv(records: DetectionRecord[]): string {
  const headers = [
    'record_id',
    'assessment_id',
    'assessment_title',
    'origin',
    'is_simulated',
    'object_class',
    'damage_severity',
    'bbox_normalized_ymin_xmin_ymax_xmax',
    'timestamp_utc',
    'latitude',
    'longitude',
    'gps_source',
    'confidence_note',
  ];

  const rows = records.map((r) => [
    r.id,
    r.assessmentId,
    r.assessmentTitle,
    r.origin,
    r.isSimulated,
    r.objectClass,
    r.damageSeverity,
    r.bbox ? `[${r.bbox.join(', ')}]` : 'Not available',
    r.timestamp,
    r.gps ? r.gps.lat.toFixed(6) : '',
    r.gps ? r.gps.lng.toFixed(6) : '',
    r.gpsSource,
    r.confidenceNote,
  ]);

  return [headers.map(escapeCsvCell).join(','), ...rows.map((row) => row.map(escapeCsvCell).join(','))].join(
    '\n'
  );
}

export function buildDetectionsGeoJson(records: DetectionRecord[]): {
  geojsonString: string;
  includedCount: number;
  excludedCount: number;
} {
  const located = records.filter((r) => r.gps !== null);
  const excludedCount = records.length - located.length;

  const featureCollection = {
    type: 'FeatureCollection',
    metadata: {
      system: 'DisasterAI',
      exportedAt: new Date().toISOString(),
      note: 'Only records with supplied or simulated GPS coordinates are included. Coordinates are never fabricated for unlocated imagery.',
      includedFeatures: located.length,
      excludedUnlocatedRecords: excludedCount,
    },
    features: located.map((r) => ({
      type: 'Feature',
      id: r.id,
      geometry: {
        type: 'Point',
        // GeoJSON standard order is [longitude, latitude]
        coordinates: [r.gps!.lng, r.gps!.lat],
      },
      properties: {
        assessmentId: r.assessmentId,
        assessmentTitle: r.assessmentTitle,
        origin: r.origin,
        isSimulated: r.isSimulated,
        objectClass: r.objectClass,
        damageSeverity: r.damageSeverity,
        bboxNormalized: r.bbox,
        timestamp: r.timestamp,
        gpsSource: r.gpsSource,
        confidenceNote: r.confidenceNote,
      },
    })),
  };

  return {
    geojsonString: JSON.stringify(featureCollection, null, 2),
    includedCount: located.length,
    excludedCount,
  };
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
