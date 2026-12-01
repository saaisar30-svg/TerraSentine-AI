import React, { useState } from 'react';
import { Check, RotateCcw, ShieldAlert, X } from 'lucide-react';
import {
  AssessmentRecord,
  RecommendationPriority,
  RecommendationRecord,
  VerificationStatus,
} from '../types/disaster';

interface RecommendationsViewProps {
  assessments: AssessmentRecord[];
  onUpdateVerification: (recommendationId: string, status: VerificationStatus) => void;
  onInspectAssessment: (assessmentId: string) => void;
}

const PRIORITY_TEXT: Record<RecommendationPriority, string> = {
  Immediate: 'text-red-400',
  High: 'text-amber-400',
  Medium: 'text-sky-400',
  Monitor: 'text-slate-300',
};

export const RecommendationsView: React.FC<RecommendationsViewProps> = ({
  assessments,
  onUpdateVerification,
  onInspectAssessment,
}) => {
  const [priorityFilter, setPriorityFilter] = useState<'All' | RecommendationPriority>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | VerificationStatus>('All');

  const allRecommendations: RecommendationRecord[] = assessments.flatMap((a) => a.recommendations);

  const filtered = allRecommendations.filter((rec) => {
    if (priorityFilter !== 'All' && rec.priority !== priorityFilter) return false;
    if (statusFilter !== 'All' && rec.verificationStatus !== statusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800/80 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          Emergency Response Recommendations
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-400">
          Explainable response priorities derived from visual scene estimates. All recommendations
          are decision-support suggestions and require human operator verification before field
          deployment.
        </p>
      </div>

      {/* Mandatory Human Verification Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-950/25 px-5 py-4 text-xs text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div className="space-y-1">
          <p className="font-semibold text-amber-200">
            Decision-Support Advisory — Human Verification Required
          </p>
          <p className="text-amber-100/80">
            AI-generated and simulated recommendations are advisory suggestions based solely on
            single-frame aerial imagery. Confirm ground conditions, road access, and responder
            safety through incident command channels prior to dispatch.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-700/50 bg-[#101D34] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {(['All', 'Immediate', 'High', 'Medium', 'Monitor'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPriorityFilter(p)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                priorityFilter === p
                  ? 'bg-sky-600 text-white'
                  : 'bg-[#0B1528] text-slate-300 hover:text-white'
              }`}
            >
              {p === 'All' ? 'All Priorities' : p}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by verification status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | VerificationStatus)}
          className="rounded-md border border-slate-700 bg-[#0B1528] px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="All">Verification: All</option>
          <option value="Pending Review">Pending Review</option>
          <option value="Verified by Operator">Verified by Operator</option>
          <option value="Dismissed">Dismissed</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-700/50 bg-[#101D34] p-10 text-center text-sm text-slate-400">
          No recommendations match the selected priority or verification filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filtered.map((rec) => (
            <article
              key={rec.id}
              className="flex flex-col justify-between rounded-lg border border-slate-700/50 bg-[#101D34] p-5"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className={`font-semibold ${PRIORITY_TEXT[rec.priority]}`}>
                    Priority: {rec.priority}
                  </span>
                  {rec.isSimulated || rec.origin === 'Simulated Demo' ? (
                    <span className="font-semibold tracking-wide text-amber-300">
                      SIMULATED DEMO — NOT LIVE AI
                    </span>
                  ) : (
                    <span className="text-slate-400">AI Suggestion · Requires Verification</span>
                  )}
                </div>

                <h2 className="text-base font-semibold text-white">{rec.title}</h2>

                <p className="text-sm leading-relaxed text-slate-300">{rec.rationale}</p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                  <span>
                    Suggested Unit:{' '}
                    <span className="font-medium text-slate-200">{rec.suggestedUnit}</span>
                  </span>
                  <span>
                    Source:{' '}
                    <button
                      type="button"
                      onClick={() => onInspectAssessment(rec.assessmentId)}
                      className="text-sky-400 underline-offset-2 hover:underline"
                    >
                      {rec.assessmentTitle}
                    </button>
                  </span>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
                <div className="text-xs">
                  Status:{' '}
                  <span
                    className={`font-semibold ${
                      rec.verificationStatus === 'Verified by Operator'
                        ? 'text-emerald-400'
                        : rec.verificationStatus === 'Dismissed'
                          ? 'text-slate-500'
                          : 'text-amber-300'
                    }`}
                  >
                    {rec.verificationStatus}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateVerification(rec.id, 'Verified by Operator')}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      rec.verificationStatus === 'Verified by Operator'
                        ? 'border-emerald-500/60 bg-emerald-950/50 text-emerald-300'
                        : 'border-slate-700 bg-[#0B1528] text-slate-200 hover:border-emerald-500/60 hover:text-emerald-300'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Verify
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateVerification(rec.id, 'Dismissed')}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      rec.verificationStatus === 'Dismissed'
                        ? 'border-slate-600 bg-slate-800 text-slate-300'
                        : 'border-slate-700 bg-[#0B1528] text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    <X className="h-3.5 w-3.5" />
                    Dismiss
                  </button>
                  {rec.verificationStatus !== 'Pending Review' && (
                    <button
                      type="button"
                      onClick={() => onUpdateVerification(rec.id, 'Pending Review')}
                      aria-label="Reset verification status"
                      className="inline-flex items-center rounded-md border border-slate-700 bg-[#0B1528] p-1.5 text-slate-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
