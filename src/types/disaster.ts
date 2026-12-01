export type DamageLevel = 'Minimal' | 'Moderate' | 'Severe' | 'Critical';

export type ObjectClass =
  | 'Person'
  | 'Building'
  | 'Vehicle'
  | 'Flooded Structure'
  | 'Blocked Road'
  | 'Rescue Craft';

export type DamageSeverity = 'None' | 'Minor' | 'Moderate' | 'Severe';

export type RecommendationPriority = 'Immediate' | 'High' | 'Medium' | 'Monitor';

export type VerificationStatus = 'Pending Review' | 'Verified by Operator' | 'Dismissed';

export type AssessmentOrigin = 'AI Estimate' | 'Simulated Demo';

export type GpsSource = 'EXIF Metadata' | 'Operator Supplied' | 'Simulated Demo' | 'Not Supplied';

export interface GpsCoordinates {
  lat: number;
  lng: number;
}

/** Normalized [ymin, xmin, ymax, xmax] in 0..1000 space */
export type NormalizedBbox = [number, number, number, number];

export interface DetectionRecord {
  id: string;
  assessmentId: string;
  assessmentTitle: string;
  objectClass: ObjectClass;
  damageSeverity: DamageSeverity;
  bbox: NormalizedBbox | null;
  timestamp: string;
  gps: GpsCoordinates | null;
  gpsSource: GpsSource;
  origin: AssessmentOrigin;
  isSimulated: boolean;
  confidenceNote: string;
}

export interface RecommendationRecord {
  id: string;
  assessmentId: string;
  assessmentTitle: string;
  priority: RecommendationPriority;
  title: string;
  rationale: string;
  suggestedUnit: string;
  origin: AssessmentOrigin;
  isSimulated: boolean;
  verificationStatus: VerificationStatus;
  createdAt: string;
}

export interface AssessmentRecord {
  id: string;
  title: string;
  sector: string;
  disasterType: string;
  fileName: string;
  imageUrl: string;
  timestamp: string;
  gps: GpsCoordinates | null;
  gpsSource: GpsSource;
  origin: AssessmentOrigin;
  isSimulated: boolean;
  modelUsed: string | null;
  peopleCount: number;
  buildingsCount: number;
  vehiclesCount: number;
  floodExtentPercent: number;
  damageLevel: DamageLevel;
  affectedAreas: string[];
  summary: string;
  detections: DetectionRecord[];
  recommendations: RecommendationRecord[];
}

export type AppView =
  | 'dashboard'
  | 'analyze'
  | 'detections'
  | 'map'
  | 'recommendations'
  | 'reports'
  | 'video';

export type DataScopeFilter = 'all' | 'ai' | 'simulated';
