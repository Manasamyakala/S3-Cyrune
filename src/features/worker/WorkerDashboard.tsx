import { useState } from 'react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  HelpCircle,
  LayoutDashboard,
  ListTodo,
  Play,
  Wallet,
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
  PageHeader,
  StatCard,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { supabase } from '@/lib/supabase';
import { ticketSchema } from '@/lib/schemas';
import type {
  Assessment,
  Assignment,
  Payout,
  Project,
  Submission,
  SupportTicket,
  UserSkill,
} from '@/lib/types';
import {
  formatDate,
  formatDateTime,
  formatINR,
  formatTimeRemaining,
  humanize,
  statusTone,
} from '@/lib/utils';

const WORKER_NAV: NavItem[] = [
  { label: 'Overview', to: '/worker', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
  { label: 'Discover projects', to: '/worker/projects', icon: <Briefcase className="h-4 w-4" /> },
  { label: 'My tasks', to: '/worker/tasks', icon: <ListTodo className="h-4 w-4" /> },
  { label: 'Skills & tests', to: '/worker/skills', icon: <Award className="h-4 w-4" /> },
  { label: 'Earnings', to: '/worker/earnings', icon: <Wallet className="h-4 w-4" /> },
  { label: 'Support', to: '/worker/support', icon: <HelpCircle className="h-4 w-4" /> },
];

export function WorkerDashboard() {
  return (
    <AppShell workspaceLabel="Contributor workspace" navItems={WORKER_NAV}>
      <Routes>
        <Route index element={<WorkerOverview />} />
        <Route path="projects" element={<WorkerProjects />} />
        <Route path="tasks" element={<WorkerTasks />} />
        <Route path="skills" element={<WorkerSkills />} />
        <Route path="earnings" element={<WorkerEarnings />} />
        <Route path="support" element={<WorkerSupport />} />
      </Routes>
    </AppShell>
  );
}

function WorkerOverview() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['worker-overview', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [projectsRes, assignmentsRes, submissionsRes, payoutsRes] = await Promise.all([
        supabase.from('projects').select('*').eq('status', 'active').order('created_at', { ascending: false }),
        supabase
          .from('assignments')
          .select('*, tasks(external_ref, language, unit_rate_paise), projects(title)')
          .eq('assignee_id', user!.id)
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('submissions')
          .select('id, latest_verdict, submitted_at, projects(title)')
          .eq('worker_id', user!.id)
          .order('submitted_at', { ascending: false })
          .limit(5),
        supabase.from('payouts').select('*').eq('worker_id', user!.id),
      ]);

      if (projectsRes.error) throw projectsRes.error;
      if (assignmentsRes.error) throw assignmentsRes.error;
      if (submissionsRes.error) throw submissionsRes.error;
      if (payoutsRes.error) throw payoutsRes.error;

      return {
        projects: (projectsRes.data ?? []) as Project[],
        assignments: (assignmentsRes.data ?? []) as unknown as Assignment[],
        submissions: (submissionsRes.data ?? []) as unknown as Submission[],
        payouts: (payoutsRes.data ?? []) as Payout[],
      };
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  const inReviewCount = (data?.submissions ?? []).filter((s) => !s.latest_verdict).length;
  const payablePaise = (data?.payouts ?? [])
    .filter((p) => p.state === 'payable')
    .reduce((sum, p) => sum + p.amount_paise, 0);
  const activeLeases = (data?.assignments ?? []).filter((a) => a.state === 'leased');

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dashboard 01 · Contributor"
        title={`Welcome, ${profile?.display_name ?? 'Contributor'}`}
        description="Find eligible projects, complete leased tasks within deadline, and track every rupee earned."
        actions={
          <Button onClick={() => navigate('/worker/tasks')}>
            <Play className="h-3.5 w-3.5" />
            Open task queue
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Available matches"
          value={data?.projects.length ?? 0}
          hint="Active projects open to claim"
          icon={<Briefcase className="h-5 w-5" />}
        />
        <StatCard
          label="Active leases"
          value={activeLeases.length}
          hint="Assigned in your workbench"
          icon={<Clock className="h-5 w-5" />}
          tone="amber"
        />
        <StatCard
          label="In review"
          value={inReviewCount}
          hint="Awaiting QA verification"
          icon={<ListTodo className="h-5 w-5" />}
        />
        <StatCard
          label="Payable"
          value={formatINR(payablePaise)}
          hint="Approved for next weekly cutoff"
          icon={<Wallet className="h-5 w-5" />}
          tone="emerald"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Live eligible projects"
            subtitle="Active projects from verified organizations"
            action={
              <Button size="sm" variant="ghost" onClick={() => navigate('/worker/projects')}>
                View all
              </Button>
            }
          />
          {data?.projects.length === 0 ? (
            <EmptyState
              title="No active projects right now"
              description="New vetted projects appear here as soon as S3 Operations approves and funds them."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {data?.projects.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{p.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {p.language_scope.join(', ')} · {formatINR(p.unit_rate_paise)} / task
                    </p>
                  </div>
                  <Badge tone="emerald">Eligible</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Recent submissions"
            subtitle="Latest work sent to blind QA review"
            action={
              <Button size="sm" variant="ghost" onClick={() => navigate('/worker/earnings')}>
                Ledger
              </Button>
            }
          />
          {data?.submissions.length === 0 ? (
            <EmptyState
              title="No submissions yet"
              description="Claim an eligible task to start building your verified S3 performance history."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {data?.submissions.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {s.projects?.title ?? 'Project task'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">{formatDateTime(s.submitted_at)}</p>
                  </div>
                  <Badge tone={statusTone(s.latest_verdict ?? 'in_review')}>
                    {s.latest_verdict ? humanize(s.latest_verdict) : 'QA Pending'}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function WorkerProjects() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [claimError, setClaimError] = useState<string | null>(null);

  const { data: projects = [], isLoading, error, refetch } = useQuery({
    queryKey: ['worker-projects'],
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('projects')
        .select('*')
        .eq('status', 'active')
        .order('created_at', { ascending: false });
      if (err) throw err;
      return (data ?? []) as Project[];
    },
  });

  const claimMutation = useMutation({
    mutationFn: async (projectId: string) => {
      setClaimError(null);
      const { data, error: err } = await supabase.rpc('claim_next_task', {
        p_project_id: projectId,
      });
      if (err) throw err;
      return data as Assignment;
    },
    onSuccess: (assignment) => {
      void queryClient.invalidateQueries({ queryKey: ['worker-assignments'] });
      navigate(`/workbench/${assignment.id}`);
    },
    onError: (err) => setClaimError((err as Error).message),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Discover"
        title="Eligible projects"
        description="Rates, language requirements, and deadlines are published transparently before you claim work."
      />

      {claimError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {claimError}
        </div>
      )}

      {projects.length === 0 ? (
        <Card>
          <EmptyState
            title="No published projects available"
            description="S3 never displays fabricated inventory. Check back once an approved pilot batch is funded and active."
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => (
            <Card key={p.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <Badge tone="crystal">{humanize(p.project_type)}</Badge>
                  <span className="text-sm font-bold text-slate-900">
                    {formatINR(p.unit_rate_paise)}
                    <span className="text-xs font-normal text-slate-500"> / task</span>
                  </span>
                </div>
                <h3 className="mt-3 text-base font-bold text-slate-900">{p.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {p.description ?? 'Managed AI evaluation and quality verification project.'}
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {p.language_scope.map((lang) => (
                    <Badge key={lang} tone="slate">{lang}</Badge>
                  ))}
                  <Badge tone="slate">Rubric {p.rubric_version}</Badge>
                </div>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                <span className="text-xs text-slate-500">
                  Due: {formatDate(p.deadline_at)}
                </span>
                <Button
                  size="sm"
                  loading={claimMutation.isPending && claimMutation.variables === p.id}
                  onClick={() => claimMutation.mutate(p.id)}
                >
                  Claim next task
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function WorkerTasks() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: assignments = [], isLoading, error, refetch } = useQuery({
    queryKey: ['worker-assignments', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('assignments')
        .select('*, tasks(external_ref, language, rubric_version, unit_rate_paise), projects(title)')
        .eq('assignee_id', user!.id)
        .order('created_at', { ascending: false });
      if (err) throw err;
      return (data ?? []) as unknown as Assignment[];
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Task Queue"
        title="My assigned tasks"
        description="Atomic task leases protect your slot until submission or expiry."
      />

      <Card>
        {assignments.length === 0 ? (
          <EmptyState
            title="Your task queue is empty"
            description="Claim a task from Discover Projects to open the 3-panel evaluation workbench."
            action={<Button onClick={() => navigate('/worker/projects')}>Browse projects</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-sky-50/50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Project</th>
                  <th className="px-5 py-3 font-semibold">Language</th>
                  <th className="px-5 py-3 font-semibold">Rate</th>
                  <th className="px-5 py-3 font-semibold">Lease</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.map((a) => (
                  <tr key={a.id} className="hover:bg-sky-50/30">
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      {a.projects?.title ?? 'Project'}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{a.tasks?.language ?? '—'}</td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">
                      {formatINR(a.tasks?.unit_rate_paise ?? 0)}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {a.state === 'leased' ? formatTimeRemaining(a.lease_expires_at) : formatDateTime(a.completed_at)}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone={statusTone(a.state)}>{humanize(a.state)}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {a.state === 'leased' && (
                        <Button size="sm" onClick={() => navigate(`/workbench/${a.id}`)}>
                          Open workbench
                        </Button>
                      )}
                    </td>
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

function WorkerSkills() {
  const { user } = useAuth();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['worker-skills', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [userSkillsRes, assessmentsRes] = await Promise.all([
        supabase.from('user_skills').select('*, skills(*)').eq('user_id', user!.id),
        supabase.from('assessments').select('*, skills(*)').eq('is_active', true),
      ]);
      if (userSkillsRes.error) throw userSkillsRes.error;
      if (assessmentsRes.error) throw assessmentsRes.error;
      return {
        userSkills: (userSkillsRes.data ?? []) as unknown as UserSkill[],
        assessments: (assessmentsRes.data ?? []) as unknown as Assessment[],
      };
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Talent Passport"
        title="Skills & qualification tracks"
        description="Reusable language and domain certifications with transparent pass bands and retakes."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="My verified skills" subtitle="Your S3 assessment passport" />
          {data?.userSkills.length === 0 ? (
            <EmptyState
              title="No completed certifications yet"
              description="Complete an active qualification track on the right to unlock higher-tier projects."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {data?.userSkills.map((us) => (
                <div key={us.id} className="flex items-center justify-between px-5 py-3.5">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{us.skills?.name}</p>
                    <p className="text-xs text-slate-500">
                      Rubric {us.rubric_version} · Retakes left: {us.retakes_remaining}
                    </p>
                  </div>
                  <Badge tone={statusTone(us.status)}>{humanize(us.status)}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Available assessments" subtitle="Active qualification tracks" />
          {data?.assessments.length === 0 ? (
            <EmptyState
              title="No assessments published"
              description="Qualification tracks appear here once seeded in the database."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {data?.assessments.map((a) => (
                <div key={a.id} className="px-5 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                    <Badge tone="crystal">{a.pass_score_pct}% pass</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{a.instructions}</p>
                  <p className="mt-2 text-[11px] text-slate-400">
                    {a.time_limit_minutes} min · {a.permitted_retakes} retakes permitted
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function WorkerEarnings() {
  const { user } = useAuth();

  const { data: payouts = [], isLoading, error, refetch } = useQuery({
    queryKey: ['worker-payouts', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('payouts')
        .select('*, projects(title)')
        .eq('worker_id', user!.id)
        .order('created_at', { ascending: false });
      if (err) throw err;
      return (data ?? []) as unknown as Payout[];
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  const sumBy = (state: string) =>
    payouts.filter((p) => p.state === state).reduce((acc, p) => acc + p.amount_paise, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Payment Clarity"
        title="INR earnings & payout ledger"
        description="Every payable record is linked to an immutable double-entry ledger transaction. No payout-unlock fees."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Payable" value={formatINR(sumBy('payable'))} icon={<Clock className="h-5 w-5" />} tone="crystal" />
        <StatCard label="Processing" value={formatINR(sumBy('processing'))} icon={<Wallet className="h-5 w-5" />} tone="amber" />
        <StatCard label="Paid" value={formatINR(sumBy('paid'))} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
      </div>

      <Card>
        <CardHeader title="Task-level payout records" subtitle="Live ledger rows scoped to your account" />
        {payouts.length === 0 ? (
          <EmptyState
            title="No payout records yet"
            description="Accepted task submissions automatically generate balanced INR payable records here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-sky-50/50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Project</th>
                  <th className="px-5 py-3 font-semibold">Reference</th>
                  <th className="px-5 py-3 font-semibold">Amount</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3.5 font-medium text-slate-900">{p.projects?.title ?? '—'}</td>
                    <td className="px-5 py-3.5 font-mono text-[11px] text-slate-500">
                      {p.provider_reference ?? p.id.slice(0, 12)}
                    </td>
                    <td className="px-5 py-3.5 font-bold text-slate-900">{formatINR(p.amount_paise)}</td>
                    <td className="px-5 py-3.5">
                      <Badge tone={statusTone(p.state)}>{humanize(p.state)}</Badge>
                    </td>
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

function WorkerSupport() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<'general' | 'payout' | 'quality_appeal' | 'access' | 'privacy_dpdp'>('general');
  const [description, setDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ['worker-tickets', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('support_tickets')
        .select('*')
        .eq('user_id', user!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as SupportTicket[];
    },
  });

  const createTicket = useMutation({
    mutationFn: async () => {
      setErrorMsg(null);
      const parsed = ticketSchema.safeParse({
        category,
        priority: 'normal',
        subject,
        description,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);
      const { error } = await supabase.from('support_tickets').insert({
        ...parsed.data,
        user_id: user!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setSubject('');
      setDescription('');
      void queryClient.invalidateQueries({ queryKey: ['worker-tickets'] });
    },
    onError: (err) => setErrorMsg((err as Error).message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Fair Participation"
        title="Support & human appeals"
        description="Submit a quality appeal, payout question, or DPDP privacy request."
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-2">
          <h3 className="text-sm font-semibold text-slate-900">Open a ticket</h3>
          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500"
              >
                <option value="general">General support</option>
                <option value="quality_appeal">Quality / rejection appeal</option>
                <option value="payout">Payout inquiry</option>
                <option value="privacy_dpdp">DPDP privacy request</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Subject</label>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Details</label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Include task ID or payout reference if applicable..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500"
              />
            </div>
            {errorMsg && <p className="text-xs text-rose-600">{errorMsg}</p>}
            <Button className="w-full" loading={createTicket.isPending} onClick={() => createTicket.mutate()}>
              Submit ticket
            </Button>
          </div>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader title="My tickets" subtitle="Tracked directly in Supabase" />
          {isLoading ? (
            <LoadingState />
          ) : tickets.length === 0 ? (
            <EmptyState title="No support tickets" description="Any inquiries or appeals you open appear here." />
          ) : (
            <div className="divide-y divide-slate-100">
              {tickets.map((t) => (
                <div key={t.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{t.subject}</p>
                    <Badge tone={statusTone(t.status)}>{humanize(t.status)}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{t.description}</p>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    {humanize(t.category)} · {formatDateTime(t.created_at)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
