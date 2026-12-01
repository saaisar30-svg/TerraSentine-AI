import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, ImageOff } from 'lucide-react';
import { DetectionRecord } from '../types/disaster';

interface AnnotatedImageViewerProps {
  imageUrl: string;
  alt: string;
  detections: DetectionRecord[];
  activeDetectionId?: string | null;
  onSelectDetection?: (id: string | null) => void;
}

const CLASS_STROKE: Record<string, string> = {
  Person: '#EF4444',
  'Rescue Craft': '#38BDF8',
  Vehicle: '#F59E0B',
  'Flooded Structure': '#FB7185',
  Building: '#60A5FA',
  'Blocked Road': '#A78BFA',
};

export const AnnotatedImageViewer: React.FC<AnnotatedImageViewerProps> = ({
  imageUrl,
  alt,
  detections,
  activeDetectionId,
  onSelectDetection,
}) => {
  const [showBoxes, setShowBoxes] = useState(true);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  const detectionsWithBoxes = detections.filter((d) => d.bbox !== null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          <span>{detectionsWithBoxes.length} localized bounding boxes</span>
          <span className="mx-2" aria-hidden="true">
            ·
          </span>
          <span>Normalized 0–1000 coordinate frame</span>
        </div>
        <button
          type="button"
          onClick={() => setShowBoxes((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-md border border-slate-700/80 bg-[#0B1528] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
        >
          {showBoxes ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {showBoxes ? 'Hide bounding boxes' : 'Show bounding boxes'}
        </button>
      </div>

      <div className="relative overflow-hidden rounded-lg border border-slate-700/60 bg-[#060C18]">
        {imgError ? (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0B1528] to-[#101D34] p-6 text-center">
            <ImageOff className="h-8 w-8 text-slate-500" />
            <p className="text-sm font-medium text-slate-300">Aerial image preview unavailable</p>
            <p className="text-xs text-slate-500">{alt}</p>
          </div>
        ) : (
          <div className="relative aspect-video w-full">
            <img
              src={imageUrl}
              alt={alt}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover"
            />
            {showBoxes && detectionsWithBoxes.length > 0 && (
              <svg
                viewBox="0 0 1000 1000"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-label="Object detection bounding boxes"
              >
                {detectionsWithBoxes.map((det) => {
                  if (!det.bbox) return null;
                  const [ymin, xmin, ymax, xmax] = det.bbox;
                  const color = CLASS_STROKE[det.objectClass] || '#38BDF8';
                  const isActive = activeDetectionId === det.id;
                  const width = Math.max(8, xmax - xmin);
                  const height = Math.max(8, ymax - ymin);
                  return (
                    <g
                      key={det.id}
                      className="pointer-events-auto cursor-pointer"
                      onClick={() => onSelectDetection?.(isActive ? null : det.id)}
                    >
                      <rect
                        x={xmin}
                        y={ymin}
                        width={width}
                        height={height}
                        fill={isActive ? `${color}33` : `${color}14`}
                        stroke={color}
                        strokeWidth={isActive ? 6 : 3}
                      />
                    </g>
                  );
                })}
              </svg>
            )}

            {showBoxes && detectionsWithBoxes.length > 0 && (
              <div className="pointer-events-none absolute inset-0">
                {detectionsWithBoxes.map((det) => {
                  if (!det.bbox) return null;
                  const [ymin, xmin] = det.bbox;
                  const color = CLASS_STROKE[det.objectClass] || '#38BDF8';
                  const isActive = activeDetectionId === det.id;
                  return (
                    <button
                      key={`${det.id}-label`}
                      type="button"
                      onClick={() => onSelectDetection?.(isActive ? null : det.id)}
                      style={{
                        top: `${Math.max(1, Math.min(92, ymin / 10))}%`,
                        left: `${Math.max(1, Math.min(82, xmin / 10))}%`,
                        borderColor: color,
                      }}
                      className={`pointer-events-auto absolute -translate-y-full rounded-sm border bg-[#08101E]/90 px-1.5 py-0.5 text-[11px] font-medium leading-none text-slate-100 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        isActive ? 'z-20 scale-105 bg-[#0F2342]' : 'z-10'
                      }`}
                    >
                      {det.objectClass}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
