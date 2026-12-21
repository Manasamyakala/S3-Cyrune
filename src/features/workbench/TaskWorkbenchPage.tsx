import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  HelpCircle,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { taskSubmissionSchema } from '@/lib/schemas';
import type { Assignment } from '@/lib/types';
import { formatINR, formatTimeRemaining } from '@/lib/utils';
import { Badge, Button, Card, ErrorState, LoadingState } from '@/components/ui';

const ERROR_TAGS = [
  'Hallucination',
  'Incorrect Fact',
  'Off-topic',
  'Poor Grammar',
  'Unsafe Content',
  'Incomplete Answer',
  'Wrong Language/Tone',
];

/**
 * PDF page 11: Original 3-panel AI Response Comparison Task Workbench.
 * Left panel: Prompt/context, instructions, criteria, exclusions.
 * Centre panel: Response A & B, radio choice, structured reason, confidence, error tags.
 * Right panel: Unit rate, lease countdown, guidelines version, allowed tools, submit.
 */
export function TaskWorkbenchPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [preferred, setPreferred] = useState<'A' | 'B' | 'tie'>('A');
  const [confidence, setConfidence] = useState<number>(4);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const { data: assignment, isLoading, error, refetch } = useQuery({
    queryKey: ['assignment', assignmentId],
    enabled: Boolean(assignmentId),
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('assignments')
        .select('*, tasks(*), projects(title, rubric_version, unit_rate_paise)')
        .eq('id', assignmentId!)
        .single();
      if (err) throw err;
      return data as unknown as Assignment;
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const parsed = taskSubmissionSchema.safeParse({
        preferred_response: preferred,
        confidence,
        error_tags: selectedTags,
        reason,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Validation failed');
      }

      const idempotencyKey = `sub:${assignmentId}:${Date.now()}`;
      const { data, error: err } = await supabase.rpc('submit_assignment', {
        p_assignment_id: assignmentId,
        p_payload: parsed.data,
        p_idempotency_key: idempotencyKey,
      });
      if (err) throw err;
      return data;
    },
    onSuccess: () => {
      setSubmittedOk(true);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['worker-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['worker-submissions'] });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Submission failed');
    },
  });

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  if (isLoading) return <LoadingState label="Loading task workbench..." />;
  if (error || !assignment) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <ErrorState
          message={error instanceof Error ? error.message : 'Assignment not found.'}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const task = assignment.tasks;
  const payload = task?.payload ?? {};
  const leaseLabel = formatTimeRemaining(assignment.lease_expires_at);
  void tick;

  return (
    <div className="min-h-screen bg-[#f8fbff]">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-sky-100 bg-white/95 px-4 backdrop-blur sm:px-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/worker/tasks')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-sky-50 hover:text-sky-700 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Task queue
          </button>
          <span className="hidden text-xs font-semibold text-slate-900 sm:inline">
            {assignment.projects?.title ?? 'Task Workbench'}
          </span>
          <Badge tone="crystal">{task?.rubric_version ?? 'v1.0'}</Badge>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <Clock className="h-3.5 w-3.5 text-sky-600" />
          <span className={leaseLabel === 'Expired' ? 'text-rose-600 font-semibold' : ''}>
            Lease: {leaseLabel}
          </span>
        </div>
      </header>

      {submittedOk ? (
        <div className="mx-auto max-w-lg px-4 py-20 text-center">
          <Card className="p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">Submission recorded</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              Your structured evaluation was validated and sent to the blind QA review queue.
              Payable INR credits are created automatically upon acceptance.
            </p>
            <div className="mt-6 flex justify-center gap-2.5">
              <Button onClick={() => navigate('/worker/tasks')}>Back to my tasks</Button>
              <Button variant="outline" onClick={() => navigate('/worker/earnings')}>
                View earnings
              </Button>
            </div>
          </Card>
        </div>
      ) : (
        <div className="mx-auto grid max-w-[1440px] gap-4 p-4 lg:grid-cols-12">
          {/* LEFT PANEL: Prompt, context, instructions, exclusions */}
          <Card className="flex flex-col gap-4 p-5 lg:col-span-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600">
              <FileText className="h-3.5 w-3.5" />
              Prompt &amp; Criteria
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-500">Redacted prompt</p>
              <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-800">
                {payload.prompt ?? 'No prompt text provided on this task item.'}
              </div>
            </div>

            {payload.context && (
              <div>
                <p className="text-[11px] font-medium text-slate-500">Reference context</p>
                <div className="mt-1.5 rounded-xl border border-sky-100 bg-sky-50/50 p-3 text-xs leading-relaxed text-slate-700">
                  {payload.context}
                </div>
              </div>
            )}

            <div>
              <p className="text-[11px] font-medium text-slate-500">Evaluation criteria</p>
              <ul className="mt-1.5 space-y-1.5 text-xs text-slate-700">
                {(Array.isArray(payload.criteria)
                  ? payload.criteria
                  : ['Factuality against context', 'Helpfulness & completeness', 'Language clarity & tone']
                ).map((c) => (
                  <li key={c} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>

            {Array.isArray(payload.exclusions) && payload.exclusions.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Known exclusions
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-amber-900">
                  {payload.exclusions.map((ex) => (
                    <li key={ex}>{ex}</li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          {/* CENTRE PANEL: Response A vs B + structured evaluation */}
          <div className="space-y-4 lg:col-span-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPreferred('A')}
                className={`rounded-2xl border p-5 text-left transition-all cursor-pointer ${
                  preferred === 'A'
                    ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-200'
                    : 'border-slate-200 bg-white hover:border-sky-300'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <Badge tone={preferred === 'A' ? 'crystal' : 'slate'}>Response A</Badge>
                  <input type="radio" checked={preferred === 'A'} readOnly className="accent-sky-600" />
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                  {payload.response_a ?? 'No Response A payload.'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPreferred('B')}
                className={`rounded-2xl border p-5 text-left transition-all cursor-pointer ${
                  preferred === 'B'
                    ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-200'
                    : 'border-slate-200 bg-white hover:border-sky-300'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <Badge tone={preferred === 'B' ? 'crystal' : 'slate'}>Response B</Badge>
                  <input type="radio" checked={preferred === 'B'} readOnly className="accent-sky-600" />
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                  {payload.response_b ?? 'No Response B payload.'}
                </p>
              </button>
            </div>

            <Card className="p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-900">Your decision</p>
                  <p className="text-[11px] text-slate-500">Choose the stronger response or mark a tie.</p>
                </div>
                <div className="flex items-center gap-2">
                  {(['A', 'tie', 'B'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setPreferred(opt)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        preferred === opt
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-sky-50'
                      }`}
                    >
                      {opt === 'tie' ? 'Tie' : `Prefer ${opt}`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-900">
                    Confidence score: <span className="text-sky-600">{confidence} / 5</span>
                  </label>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={confidence}
                  onChange={(e) => setConfidence(Number(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-900">
                  Error tags (optional)
                </label>
                <div className="flex flex-wrap gap-2">
                  {ERROR_TAGS.map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-sky-500 bg-sky-100 text-sky-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-sky-300'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-900">
                  Structured rationale (minimum 20 characters)
                </label>
                <textarea
                  rows={4}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain specifically why your chosen response better satisfies the rubric criteria..."
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                />
              </div>
            </Card>
          </div>

          {/* RIGHT PANEL: Unit rate, deadline, guidelines version, submit */}
          <Card accent className="flex flex-col justify-between gap-5 p-5 lg:col-span-3">
            <div className="space-y-4">
              <div className="rounded-xl border border-sky-200 bg-white p-4">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Task unit rate
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {formatINR(task?.unit_rate_paise ?? assignment.projects?.unit_rate_paise ?? 0)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Created as payable INR on QA acceptance.
                </p>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between border-b border-sky-100 pb-2">
                  <span className="text-slate-500">Language</span>
                  <span className="font-semibold text-slate-900">{task?.language ?? '—'}</span>
                </div>
                <div className="flex items-center justify-between border-b border-sky-100 pb-2">
                  <span className="text-slate-500">Rubric version</span>
                  <span className="font-semibold text-slate-900">{task?.rubric_version ?? 'v1.0'}</span>
                </div>
                <div className="flex items-center justify-between border-b border-sky-100 pb-2">
                  <span className="text-slate-500">Lease remaining</span>
                  <span className="font-semibold text-sky-700">{leaseLabel}</span>
                </div>
                <div className="flex items-center justify-between pb-1">
                  <span className="text-slate-500">Allowed tools</span>
                  <span className="font-semibold text-slate-900">
                    {payload.allowed_tools ?? 'No external AI'}
                  </span>
                </div>
              </div>

              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <Button
                className="w-full"
                size="lg"
                loading={submitMutation.isPending}
                disabled={assignment.state !== 'leased' || leaseLabel === 'Expired'}
                onClick={() => submitMutation.mutate()}
              >
                <Send className="h-4 w-4" />
                Submit evaluation
              </Button>
              <button
                type="button"
                onClick={() => navigate('/worker/support')}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-slate-500 hover:bg-white hover:text-sky-700 cursor-pointer"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Report ambiguity / open help
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
