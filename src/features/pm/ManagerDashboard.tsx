import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FolderKanban,
  Layers,
  LayoutDashboard,
  Plus,
  Users,
} from 'lucide-react';
import { AppShell, type NavItem } from '@/components/AppShell';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatCard,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { supabase } from '@/lib/supabase';
import { batchSchema, reviewDecisionSchema } from '@/lib/schemas';
import type { Batch, Profile, Project, Submission } from '@/lib/types';
import { formatDate, formatDateTime, formatINR, humanize, statusTone } from '@/lib/utils';

const PM_NAV: NavItem[] = [
  { label: 'Overview', to: '/manager', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
  { label: 'Projects', to: '/manager/projects', icon: <FolderKanban className="h-4 w-4" /> },
  { label: 'Batches', to: '/manager/batches', icon: <Layers className="h-4 w-4" /> },
  { label: 'Talent pool', to: '/manager/talent', icon: <Users className="h-4 w-4" /> },
  { label: 'Review queue', to: '/manager/reviews', icon: <ClipboardCheck className="h-4 w-4" /> },
  { label: 'Reports', to: '/manager/reports', icon: <BarChart3 className="h-4 w-4" /> },
];

export function ManagerDashboard() {
  return (
    <AppShell workspaceLabel="Project manager workspace" navItems={PM_NAV}>
      <Routes>
        <Route index element={<ManagerOverview />} />
        <Route path="projects" element={<ManagerProjects />} />
        <Route path="batches" element={<ManagerBatches />} />
        <Route path="talent" element={<ManagerTalent />} />
        <Route path="reviews" element={<ManagerReviews />} />
        <Route path="reports" element={<ManagerReports />} />
      </Routes>
    </AppShell>
  );
}

function ManagerOverview() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pm-overview'],
    queryFn: async () => {
      const [projectsRes, batchesRes, submissionsRes] = await Promise.all([
        supabase.from('projects').select('*, organizations(display_name)').order('created_at', { ascending: false }),
        supabase.from('batches').select('*').order('created_at', { ascending: false }),
        supabase.from('submissions').select('id, latest_verdict, submitted_at, projects(title)').order('submitted_at', { ascending: false }),
      ]);
      if (projectsRes.error) throw projectsRes.error;
      if (batchesRes.error) throw batchesRes.error;
      if (submissionsRes.error) throw submissionsRes.error;
      return {
        projects: (projectsRes.data ?? []) as Project[],
        batches: (batchesRes.data ?? []) as Batch[],
        submissions: (submissionsRes.data ?? []) as unknown as Submission[],
      };
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  const submissions = data?.submissions ?? [];
  const reviewed = submissions.filter((s) => s.latest_verdict !== null);
  const accepted = reviewed.filter((s) => s.latest_verdict === 'accepted');
  const backlog = submissions.length - reviewed.length;
  const acceptanceRate = reviewed.length > 0 ? Math.round((accepted.length / reviewed.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dashboard 02 · Project Operations"
        title="Project manager control centre"
        description="Manage assigned projects, create task batches, run blind QA reviews, and prepare client deliveries."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Assigned projects" value={data?.projects.length ?? 0} icon={<FolderKanban className="h-5 w-5" />} />
        <StatCard label="Active batches" value={data?.batches.length ?? 0} icon={<Layers className="h-5 w-5" />} />
        <StatCard label="Review backlog" value={backlog} hint="Pending QA verdict" icon={<ClipboardCheck className="h-5 w-5" />} tone="amber" />
        <StatCard label="Acceptance rate" value={reviewed.length > 0 ? `${acceptanceRate}%` : '—'} hint={`${accepted.length} / ${reviewed.length} reviewed`} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
      </div>

      <Card>
        <CardHeader title="Project operations queue" subtitle="Live rows from assigned projects" />
        {data?.projects.length === 0 ? (
          <EmptyState
            title="No assigned projects yet"
            description="Projects assigned to your PM account by S3 Operations will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-sky-50/50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Project</th>
                  <th className="px-5 py-3 font-semibold">Target</th>
                  <th className="px-5 py-3 font-semibold">Funded</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Deadline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.projects.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{p.title}</td>
                    <td className="px-5 py-3.5 text-slate-600">{p.total_target_items} items</td>
                    <td className="px-5 py-3.5 text-slate-900">{formatINR(p.budget_paise)}</td>
                    <td className="px-5 py-3.5">
                      <Badge tone={statusTone(p.status)}>{humanize(p.status)}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-slate-500">{formatDate(p.deadline_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function ManagerProjects() {
  const { data: projects = [], isLoading, error, refetch } = useQuery({
    queryKey: ['pm-projects'],
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('projects')
        .select('*, organizations(display_name)')
        .order('created_at', { ascending: false });
      if (err) throw err;
      return (data ?? []) as Project[];
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Project Setup" title="Scoped projects" description="PM cannot execute payouts; financial approvals stay separated." />
      {projects.length === 0 ? (
        <Card><EmptyState title="No projects visible" description="Wait for S3 Operations to assign you as project manager." /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => (
            <Card key={p.id} className="p-5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{p.title}</h3>
                <Badge tone={statusTone(p.status)}>{humanize(p.status)}</Badge>
              </div>
              <p className="mt-1 text-xs text-slate-500">{p.description}</p>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs">
                <div><p className="text-slate-400">Rate</p><p className="font-semibold text-slate-900">{formatINR(p.unit_rate_paise)}</p></div>
                <div><p className="text-slate-400">Spent</p><p className="font-semibold text-slate-900">{formatINR(p.spent_paise)}</p></div>
                <div><p className="text-slate-400">Quality</p><p className="font-semibold text-slate-900">{p.quality_target_pct}%</p></div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function ManagerBatches() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [name, setName] = useState('');
  const [targetItems, setTargetItems] = useState('100');
  const [isPilot, setIsPilot] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['pm-batches'],
    queryFn: async () => {
      const [bRes, pRes] = await Promise.all([
        supabase.from('batches').select('*').order('created_at', { ascending: false }),
        supabase.from('projects').select('id, title'),
      ]);
      if (bRes.error) throw bRes.error;
      if (pRes.error) throw pRes.error;
      return {
        batches: (bRes.data ?? []) as Batch[],
        projects: (pRes.data ?? []) as { id: string; title: string }[],
      };
    },
  });

  const createBatch = useMutation({
    mutationFn: async () => {
      setErrMsg(null);
      const parsed = batchSchema.safeParse({
        project_id: projectId,
        name,
        rubric_version: 'v1.0',
        target_items: Number(targetItems),
        is_pilot: isPilot,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);
      const { error } = await supabase.from('batches').insert({ ...parsed.data, created_by: user?.id });
      if (error) throw error;
    },
    onSuccess: () => {
      setOpen(false);
      setName('');
      void queryClient.invalidateQueries({ queryKey: ['pm-batches'] });
    },
    onError: (err) => setErrMsg((err as Error).message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Execution"
        title="Task batches"
        description="Group tasks under a locked rubric version with target counts and pilot flags."
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            Create batch
          </Button>
        }
      />

      <Card>
        {isLoading ? (
          <LoadingState />
        ) : data?.batches.length === 0 ? (
          <EmptyState title="No batches yet" description="Create your first batch to start organizing tasks." />
        ) : (
          <div className="divide-y divide-slate-100">
            {data?.batches.map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-4 px-5 py-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {b.name} {b.is_pilot && <Badge tone="crystal" className="ml-2">Pilot</Badge>}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Rubric {b.rubric_version} · Target: {b.target_items} items · Created {formatDate(b.created_at)}
                  </p>
                </div>
                <Badge tone={statusTone(b.status)}>{humanize(b.status)}</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Create batch" subtitle="Assign batch to a managed project">
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Project</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="">Select project...</option>
              {data?.projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Batch name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Batch A / Telugu QA" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Target items</label>
            <input type="number" value={targetItems} onChange={(e) => setTargetItems(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={isPilot} onChange={(e) => setIsPilot(e.target.checked)} className="accent-sky-600" />
            Mark as pilot batch
          </label>
          {errMsg && <p className="text-xs text-rose-600">{errMsg}</p>}
          <Button className="w-full" loading={createBatch.isPending} onClick={() => createBatch.mutate()}>Save batch</Button>
        </div>
      </Modal>
    </div>
  );
}

function ManagerTalent() {
  const { data: profiles = [], isLoading, error, refetch } = useQuery({
    queryKey: ['pm-talent'],
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (err) throw err;
      return (data ?? []) as Profile[];
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Workforce" title="Qualified talent pool" description="Filter contributors by language track and verification status." />
      <Card>
        {profiles.length === 0 ? (
          <EmptyState title="No contributor profiles found" description="Registered contributors will appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-sky-50/50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Name</th>
                  <th className="px-5 py-3 font-semibold">Languages</th>
                  <th className="px-5 py-3 font-semibold">ID verification</th>
                  <th className="px-5 py-3 font-semibold">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profiles.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3.5 font-medium text-slate-900">{p.display_name}</td>
                    <td className="px-5 py-3.5 text-slate-600">{p.languages.join(', ')}</td>
                    <td className="px-5 py-3.5"><Badge tone={statusTone(p.id_verification_status)}>{humanize(p.id_verification_status)}</Badge></td>
                    <td className="px-5 py-3.5 text-slate-500">{formatDate(p.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function ManagerReviews() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Submission | null>(null);
  const [verdict, setVerdict] = useState<'accepted' | 'rework' | 'rejected' | 'escalated'>('accepted');
  const [reasonCode, setReasonCode] = useState('meets_rubric');
  const [score, setScore] = useState('95');
  const [notes, setNotes] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data: submissions = [], isLoading, error, refetch } = useQuery({
    queryKey: ['pm-reviews'],
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('submissions')
        .select('*, projects(title), tasks(external_ref, language, payload)')
        .order('submitted_at', { ascending: false });
      if (err) throw err;
      return (data ?? []) as unknown as Submission[];
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async () => {
      if (!selected) return;
      setErrMsg(null);
      const parsed = reviewDecisionSchema.safeParse({
        verdict,
        reason_code: reasonCode,
        score: Number(score),
        notes,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);

      const { error: err } = await supabase.rpc('review_submission', {
        p_submission_id: selected.id,
        p_verdict: parsed.data.verdict,
        p_reason_code: parsed.data.reason_code,
        p_notes: parsed.data.notes,
        p_score: parsed.data.score,
      });
      if (err) throw err;
    },
    onSuccess: () => {
      setSelected(null);
      setNotes('');
      void queryClient.invalidateQueries({ queryKey: ['pm-reviews'] });
      void queryClient.invalidateQueries({ queryKey: ['pm-overview'] });
    },
    onError: (err) => setErrMsg((err as Error).message),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="QA Workspace"
        title="Blind review queue"
        description="Accepting a submission atomically posts a balanced double-entry payable record in INR."
      />
      <Card>
        {submissions.length === 0 ? (
          <EmptyState title="No submissions in queue" description="Submitted contributor tasks appear here for blind QA review." />
        ) : (
          <div className="divide-y divide-slate-100">
            {submissions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{s.projects?.title ?? 'Project'}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {s.tasks?.language ?? '—'} · Rubric {s.rubric_version} · {formatDateTime(s.submitted_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <Badge tone={statusTone(s.latest_verdict ?? 'in_review')}>
                    {s.latest_verdict ? humanize(s.latest_verdict) : 'Pending QA'}
                  </Badge>
                  {!s.latest_verdict && (
                    <Button size="sm" onClick={() => setSelected(s)}>Review</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Submit QA verdict"
        subtitle="Separation of duties enforced server-side"
      >
        <div className="space-y-4">
          {selected && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">Worker payload</p>
              <pre className="mt-1 whitespace-pre-wrap font-mono text-[11px]">
                {JSON.stringify(selected.payload, null, 2)}
              </pre>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Verdict</label>
              <select value={verdict} onChange={(e) => setVerdict(e.target.value as typeof verdict)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs">
                <option value="accepted">Accept</option>
                <option value="rework">Request rework</option>
                <option value="rejected">Reject</option>
                <option value="escalated">Escalate</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Score (0–100)</label>
              <input type="number" value={score} onChange={(e) => setScore(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Reason code</label>
            <input value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Feedback notes</label>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Specific rubric evidence..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          </div>
          {errMsg && <p className="text-xs text-rose-600">{errMsg}</p>}
          <Button className="w-full" loading={reviewMutation.isPending} onClick={() => reviewMutation.mutate()}>
            Record verdict
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function ManagerReports() {
  const { data: submissions = [], isLoading } = useQuery({
    queryKey: ['pm-reports'],
    queryFn: async () => {
      const { data, error } = await supabase.from('submissions').select('latest_verdict');
      if (error) throw error;
      return (data ?? []) as { latest_verdict: string | null }[];
    },
  });

  if (isLoading) return <LoadingState />;

  const counts = submissions.reduce<Record<string, number>>((acc, s) => {
    const key = s.latest_verdict ?? 'pending';
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Analytics" title="Quality receipt summary" description="Live verdict counts calculated from Supabase submissions." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Accepted" value={counts.accepted ?? 0} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
        <StatCard label="Rework" value={counts.rework ?? 0} icon={<ClipboardCheck className="h-5 w-5" />} tone="amber" />
        <StatCard label="Rejected" value={counts.rejected ?? 0} icon={<Layers className="h-5 w-5" />} tone="slate" />
        <StatCard label="Pending QA" value={counts.pending ?? 0} icon={<BarChart3 className="h-5 w-5" />} tone="crystal" />
      </div>
    </div>
  );
}
