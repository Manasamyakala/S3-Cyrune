import { useState } from 'react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  FileCheck2,
  FolderPlus,
  LayoutDashboard,
  Package,
  Receipt,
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
import { orgSchema, projectBriefSchema } from '@/lib/schemas';
import type { ExportRecord, Invoice, OrgMembership, Project } from '@/lib/types';
import { formatDate, formatINR, humanize, statusTone } from '@/lib/utils';

const COMPANY_NAV: NavItem[] = [
  { label: 'Overview', to: '/company', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
  { label: 'New project', to: '/company/new', icon: <FolderPlus className="h-4 w-4" /> },
  { label: 'My projects', to: '/company/projects', icon: <Package className="h-4 w-4" /> },
  { label: 'Quality reports', to: '/company/reports', icon: <FileCheck2 className="h-4 w-4" /> },
  { label: 'Billing', to: '/company/billing', icon: <Receipt className="h-4 w-4" /> },
  { label: 'Team', to: '/company/team', icon: <Users className="h-4 w-4" /> },
];

export function CompanyDashboard() {
  return (
    <AppShell workspaceLabel="Company workspace" navItems={COMPANY_NAV}>
      <Routes>
        <Route index element={<CompanyOverview />} />
        <Route path="new" element={<CompanyNewProject />} />
        <Route path="projects" element={<CompanyProjects />} />
        <Route path="reports" element={<CompanyReports />} />
        <Route path="billing" element={<CompanyBilling />} />
        <Route path="team" element={<CompanyTeam />} />
      </Routes>
    </AppShell>
  );
}

function CompanyOverview() {
  const navigate = useNavigate();
  const { user, memberships, refreshAccount } = useAuth();
  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [legalName, setLegalName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['company-overview', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [projRes, invRes, expRes] = await Promise.all([
        supabase.from('projects').select('*').order('created_at', { ascending: false }),
        supabase.from('invoices').select('*, projects(title)').order('created_at', { ascending: false }),
        supabase.from('exports').select('*, projects(title)').order('created_at', { ascending: false }),
      ]);
      if (projRes.error) throw projRes.error;
      if (invRes.error) throw invRes.error;
      if (expRes.error) throw expRes.error;
      return {
        projects: (projRes.data ?? []) as Project[],
        invoices: (invRes.data ?? []) as unknown as Invoice[],
        exports: (expRes.data ?? []) as unknown as ExportRecord[],
      };
    },
  });

  const createOrg = useMutation({
    mutationFn: async () => {
      setErrMsg(null);
      const parsed = orgSchema.safeParse({
        legal_name: legalName,
        display_name: displayName,
        contact_email: contactEmail,
        website,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);

      const { data: org, error: orgErr } = await supabase
        .from('organizations')
        .insert({
          legal_name: parsed.data.legal_name,
          display_name: parsed.data.display_name,
          contact_email: parsed.data.contact_email,
          website: parsed.data.website || null,
          created_by: user!.id,
        })
        .select()
        .single();
      if (orgErr) throw orgErr;

      const { error: memErr } = await supabase.from('org_memberships').insert({
        org_id: org.id,
        user_id: user!.id,
        role: 'owner',
        status: 'active',
      });
      if (memErr) throw memErr;
    },
    onSuccess: async () => {
      setOrgModalOpen(false);
      await refreshAccount();
      void refetch();
    },
    onError: (err) => setErrMsg((err as Error).message),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  const projects = data?.projects ?? [];
  const activeCount = projects.filter((p) => p.status === 'active').length;
  const deliveredItems = (data?.exports ?? []).reduce((acc, e) => acc + e.item_count, 0);
  const totalBudget = projects.reduce((acc, p) => acc + p.budget_paise, 0);
  const totalSpent = projects.reduce((acc, p) => acc + p.spent_paise, 0);
  const budgetPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dashboard 03 · Client Workspace"
        title="Company dashboard"
        description="Submit scoped project briefs, track funded budget utilization, and receive audited deliverables."
        actions={
          <>
            {memberships.length === 0 && (
              <Button variant="secondary" onClick={() => setOrgModalOpen(true)}>
                <Building2 className="h-4 w-4" />
                Register organization
              </Button>
            )}
            <Button onClick={() => navigate('/company/new')}>
              <FolderPlus className="h-4 w-4" />
              Create project brief
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Active projects" value={activeCount} hint={`${projects.length} total`} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Delivered items" value={deliveredItems.toLocaleString('en-IN')} hint="Audited export manifests" icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
        <StatCard label="Budget used" value={`${budgetPct}%`} hint={`${formatINR(totalSpent)} of ${formatINR(totalBudget)}`} icon={<Receipt className="h-5 w-5" />} tone="crystal" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent projects" subtitle="Live org-scoped project lifecycle" />
          {projects.length === 0 ? (
            <EmptyState
              title="No projects submitted yet"
              description="Register your organization and create a project brief to request an S3 quote."
              action={<Button size="sm" onClick={() => navigate('/company/new')}>New project brief</Button>}
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {projects.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                    <p className="text-xs text-slate-500">
                      {p.total_target_items} items · {formatINR(p.budget_paise)}
                    </p>
                  </div>
                  <Badge tone={statusTone(p.status)}>{humanize(p.status)}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Recent invoices" subtitle="Server-verified payment records" />
          {data?.invoices.length === 0 ? (
            <EmptyState title="No invoices yet" description="Invoices issued by S3 Finance appear here." />
          ) : (
            <div className="divide-y divide-slate-100">
              {data?.invoices.slice(0, 5).map((inv) => (
                <div key={inv.id} className="flex items-center justify-between px-5 py-3.5">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{inv.invoice_number}</p>
                    <p className="text-xs text-slate-500">{inv.projects?.title ?? 'Managed service'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold text-slate-900">{formatINR(inv.amount_paise + inv.tax_paise)}</p>
                    <Badge tone={statusTone(inv.status)}>{humanize(inv.status)}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Modal open={orgModalOpen} onClose={() => setOrgModalOpen(false)} title="Register organization" subtitle="Create your client workspace for scoped projects and billing">
        <div className="space-y-3">
          <input value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="Legal entity name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Brand / display name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="Authorized contact email" type="email" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="Website URL (optional)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          {errMsg && <p className="text-xs text-rose-600">{errMsg}</p>}
          <Button className="w-full" loading={createOrg.isPending} onClick={() => createOrg.mutate()}>Create organization</Button>
        </div>
      </Modal>
    </div>
  );
}

function CompanyNewProject() {
  const { memberships } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [orgId, setOrgId] = useState(memberships[0]?.org_id ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectType, setProjectType] = useState<'ai_response_evaluation' | 'factuality_check' | 'text_classification' | 'sentiment_labeling' | 'multilingual_qa'>('ai_response_evaluation');
  const [languages, setLanguages] = useState<string[]>(['Telugu', 'English']);
  const [sensitivity, setSensitivity] = useState<'standard' | 'confidential' | 'restricted'>('standard');
  const [targetItems, setTargetItems] = useState('1000');
  const [unitRateInr, setUnitRateInr] = useState('50');
  const [qualityTarget, setQualityTarget] = useState('95');
  const [rightsAttested, setRightsAttested] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const toggleLang = (lang: string) => {
    setLanguages((prev) => (prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]));
  };

  const createBrief = useMutation({
    mutationFn: async () => {
      setErrMsg(null);
      const parsed = projectBriefSchema.safeParse({
        org_id: orgId || memberships[0]?.org_id,
        title,
        description,
        project_type: projectType,
        language_scope: languages,
        sensitivity_tier: sensitivity,
        total_target_items: Number(targetItems),
        unit_rate_inr: Number(unitRateInr),
        quality_target_pct: Number(qualityTarget),
        rights_attested: rightsAttested,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);

      const unitRatePaise = Math.round(parsed.data.unit_rate_inr * 100);
      const budgetPaise = unitRatePaise * parsed.data.total_target_items;

      const { data: projectId, error } = await supabase.rpc('create_project_brief', {
        p_org_id: parsed.data.org_id,
        p_title: parsed.data.title,
        p_description: parsed.data.description,
        p_project_type: parsed.data.project_type,
        p_language_scope: parsed.data.language_scope,
        p_sensitivity_tier: parsed.data.sensitivity_tier,
        p_total_target_items: parsed.data.total_target_items,
        p_unit_rate_paise: unitRatePaise,
        p_budget_paise: budgetPaise,
        p_quality_target_pct: parsed.data.quality_target_pct,
        p_rights_attested: parsed.data.rights_attested,
      });
      if (error) throw error;
      return projectId;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company-overview'] });
      navigate('/company/projects');
    },
    onError: (err) => setErrMsg((err as Error).message),
  });

  const estBudgetPaise = Math.max(0, Number(targetItems) * Number(unitRateInr) * 100);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Project Builder"
        title="Create a new project brief"
        description="Draft projects lock terms only when submitted for S3 Operations review."
      />

      {memberships.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title="Organization required"
            description="Register your organization from the Company Overview before submitting a project brief."
            action={<Button onClick={() => navigate('/company')}>Go to overview</Button>}
          />
        </Card>
      ) : (
        <Card className="p-6">
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Organization</label>
              <select value={orgId || memberships[0]?.org_id} onChange={(e) => setOrgId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                {memberships.map((m) => (
                  <option key={m.org_id} value={m.org_id}>
                    {m.organizations?.display_name ?? m.org_id}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Project type</label>
              <select value={projectType} onChange={(e) => setProjectType(e.target.value as typeof projectType)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                <option value="ai_response_evaluation">AI Response Evaluation</option>
                <option value="factuality_check">Factuality &amp; Grounding Check</option>
                <option value="text_classification">Text Classification</option>
                <option value="sentiment_labeling">Sentiment Labeling</option>
                <option value="multilingual_qa">Multilingual QA</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Project title</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Telugu Customer Support Response Evaluation" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Scope &amp; success criteria</label>
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe dataset format (CSV/JSON), grading criteria, exclusions, and acceptance bar..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Target volume (items)</label>
              <input type="number" value={targetItems} onChange={(e) => setTargetItems(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Contributor rate (INR / item)</label>
              <input type="number" value={unitRateInr} onChange={(e) => setUnitRateInr(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Sensitivity classification</label>
              <select value={sensitivity} onChange={(e) => setSensitivity(e.target.value as typeof sensitivity)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                <option value="standard">Standard (redacted)</option>
                <option value="confidential">Confidential (NDA required)</option>
                <option value="restricted">Restricted (strict scoping)</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Quality target (%)</label>
              <input type="number" value={qualityTarget} onChange={(e) => setQualityTarget(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="md:col-span-2">
              <label className="mb-2 block text-xs font-medium text-slate-700">Languages</label>
              <div className="flex flex-wrap gap-2">
                {['Telugu', 'Hindi', 'English', 'Tamil', 'Kannada'].map((lang) => {
                  const active = languages.includes(lang);
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => toggleLang(lang)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                        active ? 'border-sky-500 bg-sky-100 text-sky-800' : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {lang}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="md:col-span-2 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/60 p-4">
              <input
                type="checkbox"
                checked={rightsAttested}
                onChange={(e) => setRightsAttested(e.target.checked)}
                className="mt-0.5 accent-sky-600"
              />
              <p className="text-xs leading-relaxed text-slate-700">
                I attest that our organization owns the rights to submit this dataset, contains no
                unlawful personal data, and agrees to S3 NDA &amp; data-processing review.
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Estimated contributor pool</p>
              <p className="text-xl font-bold text-slate-900">{formatINR(estBudgetPaise)}</p>
            </div>
            <Button size="lg" loading={createBrief.isPending} onClick={() => createBrief.mutate()}>
              Save draft project brief
            </Button>
          </div>
          {errMsg && <p className="mt-3 text-xs text-rose-600">{errMsg}</p>}
        </Card>
      )}
    </div>
  );
}

function CompanyProjects() {
  const queryClient = useQueryClient();
  const { data: projects = [], isLoading, error, refetch } = useQuery({
    queryKey: ['company-projects'],
    queryFn: async () => {
      const { data, error: err } = await supabase.from('projects').select('*').order('created_at', { ascending: false });
      if (err) throw err;
      return (data ?? []) as Project[];
    },
  });

  const submitBrief = useMutation({
    mutationFn: async (projectId: string) => {
      const { error: err } = await supabase.rpc('submit_project_brief', { p_project_id: projectId });
      if (err) throw err;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['company-projects'] }),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Tracking" title="My projects" description="Submit draft briefs for S3 Operations approval and funding." />
      <Card>
        {projects.length === 0 ? (
          <EmptyState title="No projects yet" description="Create a brief to get started." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-sky-50/50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Project</th>
                  <th className="px-5 py-3 font-semibold">Items</th>
                  <th className="px-5 py-3 font-semibold">Budget</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{p.title}</td>
                    <td className="px-5 py-3.5 text-slate-600">{p.total_target_items}</td>
                    <td className="px-5 py-3.5 text-slate-900">{formatINR(p.budget_paise)}</td>
                    <td className="px-5 py-3.5"><Badge tone={statusTone(p.status)}>{humanize(p.status)}</Badge></td>
                    <td className="px-5 py-3.5 text-right">
                      {p.status === 'draft' && (
                        <Button size="sm" loading={submitBrief.isPending} onClick={() => submitBrief.mutate(p.id)}>
                          Submit for approval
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

function CompanyReports() {
  const { data: exports = [], isLoading } = useQuery({
    queryKey: ['company-exports'],
    queryFn: async () => {
      const { data, error } = await supabase.from('exports').select('*, projects(title)').order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ExportRecord[];
    },
  });

  if (isLoading) return <LoadingState />;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="QA & Exports" title="Quality reports & manifests" description="Only your organization's approved deliverables are accessible." />
      <Card>
        {exports.length === 0 ? (
          <EmptyState title="No exports generated yet" description="Audited batch manifests appear here after PM QA sign-off." />
        ) : (
          <div className="divide-y divide-slate-100">
            {exports.map((e) => (
              <div key={e.id} className="flex items-center justify-between px-5 py-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{e.projects?.title ?? 'Project export'}</p>
                  <p className="text-xs text-slate-500">{e.item_count} accepted items · {formatDate(e.created_at)}</p>
                </div>
                <Badge tone={statusTone(e.status)}>{humanize(e.status)}</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function CompanyBilling() {
  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ['company-invoices'],
    queryFn: async () => {
      const { data, error } = await supabase.from('invoices').select('*, projects(title)').order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Invoice[];
    },
  });

  if (isLoading) return <LoadingState />;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Billing" title="Invoices & payment history" description="All amounts are stored in integer INR paise and verified server-side." />
      <Card>
        {invoices.length === 0 ? (
          <EmptyState title="No invoices issued" description="Once a project brief is approved, invoices and receipts appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-sky-50/50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Invoice #</th>
                  <th className="px-5 py-3 font-semibold">Project</th>
                  <th className="px-5 py-3 font-semibold">Amount</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-5 py-3.5 font-mono font-semibold text-slate-900">{inv.invoice_number}</td>
                    <td className="px-5 py-3.5 text-slate-600">{inv.projects?.title ?? '—'}</td>
                    <td className="px-5 py-3.5 font-bold text-slate-900">{formatINR(inv.amount_paise + inv.tax_paise)}</td>
                    <td className="px-5 py-3.5"><Badge tone={statusTone(inv.status)}>{humanize(inv.status)}</Badge></td>
                    <td className="px-5 py-3.5 text-slate-500">{formatDate(inv.due_at)}</td>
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

function CompanyTeam() {
  const { data: members = [], isLoading } = useQuery({
    queryKey: ['company-team'],
    queryFn: async () => {
      const { data, error } = await supabase.from('org_memberships').select('*, organizations(display_name)');
      if (error) throw error;
      return (data ?? []) as unknown as OrgMembership[];
    },
  });

  if (isLoading) return <LoadingState />;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Access" title="Organization team" description="Scoped roles for owners, admins, billing, and viewers." />
      <Card>
        {members.length === 0 ? (
          <EmptyState title="No team memberships" description="Register an organization to invite colleagues." />
        ) : (
          <div className="divide-y divide-slate-100">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between px-5 py-3.5">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{m.organizations?.display_name ?? 'Organization'}</p>
                  <p className="font-mono text-[11px] text-slate-500">{m.user_id}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="crystal">{humanize(m.role)}</Badge>
                  <Badge tone={statusTone(m.status)}>{humanize(m.status)}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
