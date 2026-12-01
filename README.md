# DisasterAI – Intelligent Disaster Assessment & Response System

DisasterAI is an emergency management web application for assessing aerial disaster imagery (floods, storm surges, infrastructure washouts) using **Gemini AI** visual analysis and **Google Maps Platform** coordinate plotting.

> **Decision-Support Notice:** All AI-generated counts, bounding boxes, damage levels, and response recommendations are visual estimates requiring human verification by incident command before operational dispatch.

## Implemented Features

1. **Operational Dashboard:** Displays total estimated people, buildings, vehicles, affected areas, peak damage level, object-class breakdown charts, and flood extent comparisons. Includes a filter toggle between **All Records**, **AI Estimates**, and **Simulated Demo**.
2. **Aerial Image Upload & Gemini Analysis (`/api/analyze-image`):** Upload JPEG, PNG, or WebP aerial imagery (or load sample aerial scenes) for server-side Gemini (`gemini-4-hydrogen`) visual analysis. Extracts embedded JPEG EXIF GPS coordinates client-side when available, or accepts optional manual coordinates. Missing coordinates are never fabricated.
3. **Interactive Bounding Box Inspector:** Toggleable SVG bounding boxes (`[ymin, xmin, ymax, xmax]` in normalized `0–1000` coordinates) linked to individual detection records.
4. **Detection Records Table:** Filterable and searchable table showing object class, damage severity, bounding box coordinates, UTC timestamp, supplied GPS coordinates, and data origin (`AI Estimate` vs `Simulated Demo`).
5. **Disaster Map (`@vis.gl/react-google-maps`):** Interactive Google Map using `AdvancedMarker` and `InfoWindow` to plot only assessments with supplied or simulated GPS coordinates. Unlocated assessments are listed separately.
6. **Emergency Recommendations:** Explainable response priorities grounded in observed image evidence with interactive coordinator verification status (`Pending Review`, `Verified by Operator`, `Dismissed`).
7. **Reports & Geospatial Export:** Download detection records as RFC-4180 **CSV** or RFC-7946 **GeoJSON** (GeoJSON includes only GPS-located records).
8. **Video Analysis:**
   - **Implemented:** Local HTML5 video upload (`MP4`, `WebM`, `MOV`), metadata inspection, and capturing the current paused keyframe to send to Gemini image analysis.
   - **Demo Placeholders:** Continuous multi-frame object tracking, SRT/KLV drone telemetry sync, and live RTSP stream ingestion are clearly marked as unimplemented prototype placeholders.

## Prerequisites & Setup

- **Node.js** `>= 22`
- **Gemini API Key** (`GEMINI_API_KEY`) — used strictly server-side in `server.ts`.
- **Google Maps Platform API Key** (`VITE_GOOGLE_MAPS_API_KEY`) — Maps JavaScript API enabled.

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` (or configure secrets in your hosting environment):

```env
GEMINI_API_KEY="your_gemini_api_key"
VITE_GOOGLE_MAPS_API_KEY="your_google_maps_api_key"
```

### 3. Run Development Server

Starts the Express backend and Vite middleware on port `3000`:

```bash
npm run dev
```

### 4. Type Check & Production Build

```bash
npm run lint
npm run build
npm start
```

## Architecture Overview

- `server.ts` — Express server hosting Vite in development, static `dist/` assets in production, `/api/health`, and `/api/analyze-image` (server-side `@google/genai` SDK).
- `src/utils/exifGps.ts` — Zero-dependency client-side JPEG EXIF GPS reader.
- `src/utils/exporters.ts` — CSV and GeoJSON report generators.
- `src/data/simulatedData.ts` — Pre-loaded sample dataset clearly labeled as `Simulated Demo`.
- `src/components/*` — Modular React views for Dashboard, Image Analysis, Detections, Disaster Map, Recommendations, Reports, and Video Analysis.
