import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  FileDown,
  Film,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  ScanSearch,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { DetectionRecordsView } from './components/DetectionRecordsView';
import { DisasterMapView } from './components/DisasterMapView';
import { ImageAnalysisView } from './components/ImageAnalysisView';
import { RecommendationsView } from './components/RecommendationsView';
import { ReportsView } from './components/ReportsView';
import { VideoAnalysisView } from './components/VideoAnalysisView';
import { SIMULATED_ASSESSMENTS } from './data/simulatedData';
import {
  AppView,
  AssessmentRecord,
  DataScopeFilter,
  VerificationStatus,
} from './types/disaster';

const STORAGE_KEY = 'disasterai_assessments_v1';

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analyze', label: 'Image Analysis', icon: ScanSearch },
  { id: 'detections', label: 'Detection Records', icon: Table2 },
  { id: 'map', label: 'Disaster Map', icon: MapIcon },
  { id: 'recommendations', label: 'Recommendations', icon: ClipboardCheck },
  { id: 'reports', label: 'Reports & Export', icon: FileDown },
  { id: 'video', label: 'Video Analysis', icon: Film },
];

export default function App() {
  const [assessments, setAssessments] = useState<AssessmentRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as AssessmentRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage read errors and fall back to simulated dataset
    }
    return SIMULATED_ASSESSMENTS;
  });

  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [scopeFilter, setScopeFilter] = useState<DataScopeFilter>('all');
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string | null>(
    SIMULATED_ASSESSMENTS[0].id
  );
  const [focusedMapAssessmentId, setFocusedMapAssessmentId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [geminiQuotaMessage, setGeminiQuotaMessage] = useState<string | null>(null);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(assessments));
    } catch {
      // If large base64 images exceed localStorage quota, keep state in memory cleanly
    }
  }, [assessments]);

  const selectedAssessment =
    assessments.find((a) => a.id === selectedAssessmentId) ?? assessments[0] ?? null;

  const handleAnalysisComplete = (newAssessment: AssessmentRecord) => {
    setAssessments((prev) => [newAssessment, ...prev]);
    setSelectedAssessmentId(newAssessment.id);
    if (newAssessment.gps) {
      setFocusedMapAssessmentId(newAssessment.id);
    }
    if (!newAssessment.isSimulated) {
      setGeminiQuotaMessage(null);
    } else if (scopeFilter === 'ai') {
      setScopeFilter('all');
    }
    setActiveView('analyze');
  };

  const handleInspectAssessment = (assessmentId: string) => {
    setSelectedAssessmentId(assessmentId);
    setActiveView('analyze');
    setMobileNavOpen(false);
  };

  const handleOpenMapForAssessment = (assessmentId: string) => {
    setFocusedMapAssessmentId(assessmentId);
    setActiveView('map');
    setMobileNavOpen(false);
  };

  const handleUpdateVerification = (recommendationId: string, status: VerificationStatus) => {
    setAssessments((prev) =>
      prev.map((assessment) => ({
        ...assessment,
        recommendations: assessment.recommendations.map((rec) =>
          rec.id === recommendationId ? { ...rec, verificationStatus: status } : rec
        ),
      }))
    );
  };

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-[#08101E] text-slate-100">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Primary navigation"
          className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-800/80 bg-[#0B1528] lg:flex"
        >
          <div>
            <div className="border-b border-slate-800/80 px-6 py-5">
              <a
                href="#dashboard"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveView('dashboard');
                }}
                className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                DisasterAI
              </a>
            </div>

            <nav className="space-y-1 p-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveView(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      isActive
                        ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30'
                        : 'text-slate-300 border border-transparent hover:bg-[#101D34] hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-4 border-t border-slate-800/80 p-5 text-xs text-slate-400">
            <div className="space-y-2">
              <p className="font-medium text-slate-300">Analysis Engine Mode</p>
              <div
                role="group"
                aria-label="Analysis mode selector"
                className="grid grid-cols-2 gap-1 rounded-md border border-slate-700/80 bg-[#08101E] p-1"
              >
                <button
                  type="button"
                  onClick={() => setDemoMode(false)}
                  className={`rounded px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    !demoMode ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Live Gemini
                </button>
                <button
                  type="button"
                  onClick={() => setDemoMode(true)}
                  className={`rounded px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    demoMode ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Demo Mode
                </button>
              </div>
            </div>

            <div>
              <p className="font-medium text-slate-300">Human Verification Policy</p>
              <p className="mt-1 leading-relaxed">
                Gemini visual estimates and response priorities require human verification before
                field dispatch.
              </p>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/70"
              aria-hidden="true"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col justify-between border-r border-slate-800 bg-[#0B1528]">
              <div>
                <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                  <span className="font-display text-lg font-bold text-white">DisasterAI</span>
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    aria-label="Close navigation menu"
                    className="rounded-md p-2 text-slate-300 hover:bg-[#101D34] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <nav className="space-y-1 p-4">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveView(item.id);
                          setMobileNavOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30'
                            : 'text-slate-300 border border-transparent hover:bg-[#101D34] hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
              <div className="space-y-3 border-t border-slate-800 p-4 text-xs text-slate-400">
                <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-700 bg-[#08101E] p-1">
                  <button
                    type="button"
                    onClick={() => setDemoMode(false)}
                    className={`rounded px-2 py-1.5 text-[11px] font-medium ${
                      !demoMode ? 'bg-sky-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    Live Gemini
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoMode(true)}
                    className={`rounded px-2 py-1.5 text-[11px] font-medium ${
                      demoMode ? 'bg-amber-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    Demo Mode
                  </button>
                </div>
                <p>
                  Simulated demo records are explicitly labeled alongside live Gemini AI estimates.
                </p>
              </div>
            </aside>
          </div>
        )}

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between gap-4 border-b border-slate-800/80 bg-[#0B1528] px-4 py-3.5 sm:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex items-center justify-center rounded-md border border-slate-700 bg-[#101D34] p-2 text-slate-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="font-display font-semibold text-white lg:hidden">DisasterAI</span>
                <span className="text-slate-500 lg:hidden" aria-hidden="true">
                  /
                </span>
                <span className="truncate font-medium text-slate-200">{activeNavLabel}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveView('analyze')}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Image
            </button>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
            {(demoMode || geminiQuotaMessage) && (
              <div
                role="status"
                className="mb-6 flex flex-col gap-3 rounded-lg border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-100 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="space-y-0.5">
                    {demoMode ? (
                      <>
                        <p className="font-semibold text-amber-200">
                          Demo Mode Active — Using Simulated Sample Detection Data
                        </p>
                        <p className="text-amber-100/85">
                          {geminiQuotaMessage
                            ? `${geminiQuotaMessage} Demo outputs are clearly labeled Simulated Demo and kept separate from real AI analyses.`
                            : 'New image assessments in Demo Mode generate simulated sample detections locally without making Gemini API requests, and are never labeled as real AI results.'}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold text-amber-200">
                          Real Gemini AI Analysis Unavailable
                        </p>
                        <p className="text-amber-100/85">{geminiQuotaMessage}</p>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDemoMode((prev) => !prev)}
                  className="self-start rounded-md border border-amber-500/50 bg-[#0B1528] px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:border-amber-400 hover:text-white whitespace-nowrap shrink-0 sm:self-center"
                >
                  {demoMode ? 'Switch to Live Gemini' : 'Enable Demo Mode'}
                </button>
              </div>
            )}

            {activeView === 'dashboard' && (
              <DashboardView
                assessments={assessments}
                scopeFilter={scopeFilter}
                onChangeScopeFilter={setScopeFilter}
                onNavigate={setActiveView}
                onInspectAssessment={handleInspectAssessment}
              />
            )}

            {activeView === 'analyze' && (
              <ImageAnalysisView
                selectedAssessment={selectedAssessment}
                demoMode={demoMode}
                geminiQuotaMessage={geminiQuotaMessage}
                onToggleDemoMode={setDemoMode}
                onGeminiQuotaError={setGeminiQuotaMessage}
                onAnalysisComplete={handleAnalysisComplete}
                onSelectAssessment={setSelectedAssessmentId}
                onOpenMap={() => {
                  if (selectedAssessment?.gps) {
                    setFocusedMapAssessmentId(selectedAssessment.id);
                  }
                  setActiveView('map');
                }}
                onOpenRecommendations={() => setActiveView('recommendations')}
                onOpenReports={() => setActiveView('reports')}
              />
            )}

            {activeView === 'detections' && (
              <DetectionRecordsView
                assessments={assessments}
                onInspectAssessment={handleInspectAssessment}
                onOpenMapForAssessment={handleOpenMapForAssessment}
              />
            )}

            {activeView === 'map' && (
              <DisasterMapView
                assessments={assessments}
                focusedAssessmentId={focusedMapAssessmentId}
                onFocusAssessment={setFocusedMapAssessmentId}
                onInspectAssessment={handleInspectAssessment}
              />
            )}

            {activeView === 'recommendations' && (
              <RecommendationsView
                assessments={assessments}
                onUpdateVerification={handleUpdateVerification}
                onInspectAssessment={handleInspectAssessment}
              />
            )}

            {activeView === 'reports' && <ReportsView assessments={assessments} />}

            {activeView === 'video' && (
              <VideoAnalysisView
                demoMode={demoMode}
                onToggleDemoMode={setDemoMode}
                onGeminiQuotaError={setGeminiQuotaMessage}
                onFrameAnalyzed={handleAnalysisComplete}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
