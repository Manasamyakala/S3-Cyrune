import { Route, Routes } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Building2,
  FolderKanban,
  LayoutDashboard,
  ShieldCheck,
  Users,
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
import { supabase } from '@/lib/supabase';
import type {
  AuditEvent,
  Dispute,
  LedgerEntry,
  Organization,
  PayoutBatch,
  Profile,
  Project,
} from '@/lib/types';
import { formatDate, formatDateTime, formatINR, humanize, statusTone } from '@/lib/utils';

const ADMIN_NAV: NavItem[] = [
  { label: 'Overview', to: '/admin', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
  { label: 'Organizations', to: '/admin/organizations', icon: <Building2 className="h-4 w-4" /> },
  { label: 'Contributors', to: '/admin/contributors', icon: <Users className="h-4 w-4" /> },
  { label: 'Projects', to: '/admin/projects', icon: <FolderKanban className="h-4 w-4" /> },
  { label: 'Finance', to: '/admin/finance', icon: <Wallet className="h-4 w-4" /> },
  { label: 'Trust & safety', to: '/admin/trust', icon: <ShieldCheck className="h-4 w-4" /> },
];

export function AdminDashboard() {
  return (
    <AppShell workspaceLabel="S3 Control Centre" navItems={ADMIN_NAV}>
      <Routes>
        <Route index element={<AdminOverview />} />
        <Route path="organizations" element={<AdminOrganizations />} />
        <Route path="contributors" element={<AdminContributors />} />
        <Route path="projects" element={<AdminProjects />} />
        <Route path="finance" element={<AdminFinance />} />
        <Route path="trust" element={<AdminTrust />} />
      </Routes>
    </AppShell>
  );
}

function AdminOverview() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => {
      const [orgRes, batchRes, disputeRes, auditRes] = await Promise.all([
        supabase.from('organizations').select('*').order('created_at', { ascending: false }),
        supabase.from('payout_batches').select('*').order('created_at', { ascending: false }),
        supabase.from('disputes').select('*, projects(title)').order('created_at', { ascending: false }),
        supabase.from('audit_events').select('*').order('created_at', { ascending: false }).limit(12),
      ]);
      if (orgRes.error) throw orgRes.error;
      if (batchRes.error) throw batchRes.error;
      if (disputeRes.error) throw disputeRes.error;
      if (auditRes.error) throw auditRes.error;
      return {
        orgs: (orgRes.data ?? []) as Organization[],
        batches: (batchRes.data ?? []) as PayoutBatch[],
        disputes: (disputeRes.data ?? []) as unknown as Dispute[],
        auditEvents: (auditRes.data ?? []) as AuditEvent[],
      };
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  const pendingOrgs = (data?.orgs ?? []).filter((o) => o.verification_status === 'pending').length;
  const openDisputes = (data?.disputes ?? []).filter((d) => d.status === 'open').length;
  const batchTotalPaise = (data?.batches ?? [])
    .filter((b) => ['draft', 'pending_approval'].includes(b.status))
    .reduce((sum, b) => sum + b.total_amount_paise, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dashboard 04 · Platform Control"
        title="S3 control centre"
        description="Separation of duties across operations, finance, trust, and security. All actions are immutably logged."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending verification" value={pendingOrgs} hint="Organizations awaiting review" icon={<Building2 className="h-5 w-5" />} tone="amber" />
        <StatCard label="Payout queue" value={formatINR(batchTotalPaise)} hint="Awaiting finance approval" icon={<Wallet className="h-5 w-5" />} tone="crystal" />
        <StatCard label="Open disputes" value={openDisputes} hint="Human appeal resolution" icon={<AlertTriangle className="h-5 w-5" />} tone="slate" />
        <StatCard label="Audit events" value={data?.auditEvents.length ?? 0} hint="Latest immutable log slice" icon={<Activity className="h-5 w-5" />} tone="emerald" />
      </div>

      <Card>
        <CardHeader title="Immutable audit log" subtitle="Latest platform-wide events" />
        {data?.auditEvents.length === 0 ? (
          <EmptyState title="No audit events yet" description="Actions across all four dashboards appear here automatically." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-sky-50/50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Scope</th>
                  <th className="px-5 py-3 font-semibold">Action</th>
                  <th className="px-5 py-3 font-semibold">Resource</th>
                  <th className="px-5 py-3 font-semibold">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.auditEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-5 py-3"><Badge tone="crystal">{ev.scope}</Badge></td>
                    <td className="px-5 py-3 font-mono text-[11px] font-medium text-slate-900">{ev.action}</td>
                    <td className="px-5 py-3 text-slate-500">{ev.resource_type} · {ev.resource_id.slice(0, 8)}</td>
                    <td className="px-5 py-3 text-slate-500">{formatDateTime(ev.created_at)}</td>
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

function AdminOrganizations() {
  const queryClient = useQueryClient();
  const { data: orgs = [], isLoading } = useQuery({
    queryKey: ['admin-orgs'],
    queryFn: async () => {
      const { data, error } = await supabase.from('organizations').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Organization[];
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'verified' | 'suspended' }) => {
      const { error } = await supabase.from('organizations').update({ verification_status: status }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin-orgs'] }),
  });

  if (isLoading) return <LoadingState />;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Trust Operations" title="Organizations" description="Verify legal entities before publishing funded projects." />
      <Card>
        {orgs.length === 0 ? (
          <EmptyState title="No organizations registered" description="Companies registering on S3 appear here for verification." />
        ) : (
          <div className="divide-y divide-slate-100">
            {orgs.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{o.legal_name}</p>
                  <p className="text-xs text-slate-500">{o.contact_email} · Registered {formatDate(o.created_at)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={statusTone(o.verification_status)}>{humanize(o.verification_status)}</Badge>
                  {o.verification_status !== 'verified' && (
                    <Button size="sm" onClick={() => updateStatus.mutate({ id: o.id, status: 'verified' })}>Verify</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function AdminContributors() {
  const { data: profiles = [], isLoading } = useQuery({
    queryKey: ['admin-contributors'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Profile[];
    },
  });

  if (isLoading) return <LoadingState />;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Directory" title="Contributors" description="Live contributor directory with ID and payout onboarding status." />
      <Card>
        {profiles.length === 0 ? (
          <EmptyState title="No contributors found" description="Users signing up appear here automatically." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-sky-50/50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Name</th>
                  <th className="px-5 py-3 font-semibold">Email</th>
                  <th className="px-5 py-3 font-semibold">ID Status</th>
                  <th className="px-5 py-3 font-semibold">Payout Setup</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profiles.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3.5 font-medium text-slate-900">{p.display_name}</td>
                    <td className="px-5 py-3.5 text-slate-600">{p.email}</td>
                    <td className="px-5 py-3.5"><Badge tone={statusTone(p.id_verification_status)}>{humanize(p.id_verification_status)}</Badge></td>
                    <td className="px-5 py-3.5"><Badge tone={statusTone(p.payout_setup_status)}>{humanize(p.payout_setup_status)}</Badge></td>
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

function AdminProjects() {
  const queryClient = useQueryClient();
  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['admin-projects'],
    queryFn: async () => {
      const { data, error } = await supabase.from('projects').select('*, organizations(display_name)').order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Project[];
    },
  });

  const transition = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Project['status'] }) => {
      const { error } = await supabase.rpc('admin_transition_project', {
        p_project_id: id,
        p_target_status: status,
        p_reason: 'Admin control centre action',
      });
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin-projects'] }),
  });

  if (isLoading) return <LoadingState />;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Project Control" title="Approve & publish projects" description="Commercial state machine: draft → submitted → approved → funded → active." />
      <Card>
        {projects.length === 0 ? (
          <EmptyState title="No projects in system" description="Company-submitted briefs appear here for Ops approval." />
        ) : (
          <div className="divide-y divide-slate-100">
            {projects.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                  <p className="text-xs text-slate-500">
                    {p.organizations?.display_name ?? 'Org'} · {formatINR(p.budget_paise)} · {p.total_target_items} items
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={statusTone(p.status)}>{humanize(p.status)}</Badge>
                  {p.status === 'submitted' && (
                    <Button size="sm" onClick={() => transition.mutate({ id: p.id, status: 'approved' })}>Approve</Button>
                  )}
                  {p.status === 'approved' && (
                    <Button size="sm" onClick={() => transition.mutate({ id: p.id, status: 'funded' })}>Mark funded</Button>
                  )}
                  {p.status === 'funded' && (
                    <Button size="sm" onClick={() => transition.mutate({ id: p.id, status: 'active' })}>Publish active</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function AdminFinance() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['admin-finance'],
    queryFn: async () => {
      const [batchRes, entryRes] = await Promise.all([
        supabase.from('payout_batches').select('*').order('created_at', { ascending: false }),
        supabase
          .from('ledger_entries')
          .select('*, ledger_accounts(code, name), ledger_transactions(source_type, description)')
          .order('created_at', { ascending: false })
          .limit(30),
      ]);
      if (batchRes.error) throw batchRes.error;
      if (entryRes.error) throw entryRes.error;
      return {
        batches: (batchRes.data ?? []) as PayoutBatch[],
        entries: (entryRes.data ?? []) as unknown as LedgerEntry[],
      };
    },
  });

  const approveBatch = useMutation({
    mutationFn: async (batchId: string) => {
      const { error } = await supabase.rpc('approve_payout_batch', { p_batch_id: batchId });
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin-finance'] }),
  });

  if (isLoading) return <LoadingState />;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Finance Controls" title="Payout batches & double-entry ledger" description="Maker/checker enforced in SQL: preparer cannot approve own batch." />

      <Card>
        <CardHeader title="Payout batches" subtitle="Independent finance approval required" />
        {data?.batches.length === 0 ? (
          <EmptyState title="No payout batches created" description="Weekly payout batches appear here for finance authorization." />
        ) : (
          <div className="divide-y divide-slate-100">
            {data?.batches.map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-4 px-5 py-4">
                <div>
                  <p className="font-mono text-sm font-semibold text-slate-900">{b.batch_code}</p>
                  <p className="text-xs text-slate-500">Total: {formatINR(b.total_amount_paise)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={statusTone(b.status)}>{humanize(b.status)}</Badge>
                  {['draft', 'pending_approval'].includes(b.status) && (
                    <Button size="sm" onClick={() => approveBatch.mutate(b.id)}>Approve batch</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Ledger journal entries" subtitle="Balanced integer paise postings (immutable)" />
        {data?.entries.length === 0 ? (
          <EmptyState title="Ledger is empty" description="Accepted task reviews automatically post balanced debit/credit rows here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-sky-50/50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Account</th>
                  <th className="px-5 py-3 font-semibold">Direction</th>
                  <th className="px-5 py-3 font-semibold">Amount</th>
                  <th className="px-5 py-3 font-semibold">Source</th>
                  <th className="px-5 py-3 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.entries.map((e) => (
                  <tr key={e.id}>
                    <td className="px-5 py-3 font-medium text-slate-900">{e.ledger_accounts?.name ?? e.account_id}</td>
                    <td className="px-5 py-3"><Badge tone={e.direction === 'credit' ? 'emerald' : 'crystal'}>{e.direction.toUpperCase()}</Badge></td>
                    <td className="px-5 py-3 font-bold text-slate-900">{formatINR(e.amount_paise)}</td>
                    <td className="px-5 py-3 text-slate-500">{e.ledger_transactions?.description ?? '—'}</td>
                    <td className="px-5 py-3 text-slate-500">{formatDateTime(e.created_at)}</td>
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

function AdminTrust() {
  const { data: disputes = [], isLoading } = useQuery({
    queryKey: ['admin-disputes'],
    queryFn: async () => {
      const { data, error } = await supabase.from('disputes').select('*, projects(title)').order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Dispute[];
    },
  });

  if (isLoading) return <LoadingState />;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Trust & Safety" title="Disputes & appeals" description="Human-reviewed quality appeals and escalations." />
      <Card>
        {disputes.length === 0 ? (
          <EmptyState title="No active disputes" description="Appeals raised by contributors appear here for independent review." />
        ) : (
          <div className="divide-y divide-slate-100">
            {disputes.map((d) => (
              <div key={d.id} className="px-5 py-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{d.projects?.title ?? 'Dispute'}</p>
                  <Badge tone={statusTone(d.status)}>{humanize(d.status)}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600">{d.reason}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
