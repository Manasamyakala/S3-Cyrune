import { Link } from 'react-router-dom';
import {
  ArrowRight, Building2, CheckCircle2, ClipboardCheck, Globe2, Lock,
  ShieldCheck, UserCheck, Wallet,
} from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';

const DASHBOARDS = [
  {
    icon: UserCheck,
    number: '01',
    title: 'Contributor Dashboard',
    desc: 'Skill passports, eligible Telugu/Hindi/English projects, atomic task leases, live INR payout ledger, and human appeal support.',
    path: '/worker',
  },
  {
    icon: ClipboardCheck,
    number: '02',
    title: 'Project Manager Dashboard',
    desc: 'Batch setup, rubric versioning, qualified talent allocation, blind QA review queue, and client-approved export manifests.',
    path: '/manager',
  },
  {
    icon: Building2,
    number: '03',
    title: 'Company Dashboard',
    desc: 'Organization onboarding, project brief builder with rights attestation, quote & funding tracking, QA sampling, and invoices.',
    path: '/company',
  },
  {
    icon: ShieldCheck,
    number: '04',
    title: 'Platform Admin Dashboard',
    desc: 'Separated ops, finance, trust & safety controls, maker/checker payout batch approvals, disputes, and immutable audit logs.',
    path: '/admin',
  },
];

const LIFECYCLE = ['Intake', 'Approve', 'Qualify', 'Deliver', 'Settle'];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-sky-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-sky-100 bg-[#f5fbff]">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl crystal-gradient-btn text-sm font-extrabold text-white">S3</div>
            <div>
              <p className="text-sm font-bold tracking-tight text-slate-900">Safe Security Service</p>
              <p className="text-[10px] font-medium uppercase tracking-wider text-sky-600">Trusted AI &amp; Data Marketplace</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/auth"><Button variant="ghost" size="sm">Sign in</Button></Link>
            <Link to="/auth"><Button size="sm">Open Workspace <ArrowRight className="h-3.5 w-3.5" /></Button></Link>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-sky-100 bg-sky-50">
        <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
          <div className="max-w-3xl">
            <Badge tone="crystal" className="mb-3">India-first managed marketplace · Telugu · Hindi · English</Badge>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.1]">
              The operating platform for{' '}
              <span className="bg-gradient-to-r from-sky-600 to-sky-400 bg-clip-text text-transparent">trusted AI evaluation</span>{' '}
              and verified data work.
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600">
              Four role-based dashboards connected by one commercial lifecycle — from scoped
              company brief and atomic task workbench to blind QA review, double-entry INR
              ledger, and reconciled payouts.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Link to="/auth"><Button size="lg">Launch S3 Workspace <ArrowRight className="h-4 w-4" /></Button></Link>
              <a href="#dashboards"><Button variant="outline" size="lg">Explore four dashboards</Button></a>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {LIFECYCLE.map((step, idx) => (
              <div key={step} className="flex items-center gap-3 rounded-2xl border border-sky-200 bg-sky-100/60 px-4 py-3 shadow-xs">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-xs font-bold text-sky-700">0{idx + 1}</span>
                <span className="text-xs font-semibold text-slate-800">{step}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="dashboards" className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-600">Role-based architecture</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Four dynamic dashboards. Zero static data.</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Every KPI, queue, ledger entry, and export manifest is queried live from Supabase
            PostgreSQL with strict Row Level Security and atomic RPC functions.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {DASHBOARDS.map((d) => {
            const Icon = d.icon;
            return (
              <Card key={d.number} className="landing-card group p-5 transition-all hover:border-sky-300">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sky-600"><Icon className="h-5 w-5" /></div>
                  <span className="text-xs font-bold text-sky-500">DASHBOARD {d.number}</span>
                </div>
                <h3 className="mt-3 text-lg font-bold text-slate-900">{d.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{d.desc}</p>
                <Link to={d.path} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:text-sky-800">
                  Open workspace <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="border-t border-sky-100 bg-sky-50 py-7">
        <div className="mx-auto grid max-w-[1440px] gap-6 px-4 sm:grid-cols-3 sm:px-6 lg:px-8">
          <div className="flex gap-3.5">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
            <div><h4 className="text-sm font-semibold text-slate-900">Deny-by-default RLS</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">Tenant isolation across organizations, projects, tasks, and payouts enforced at the Postgres database layer.</p></div>
          </div>
          <div className="flex gap-3.5">
            <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
            <div><h4 className="text-sm font-semibold text-slate-900">Double-entry INR ledger</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">Integer paise accounting with immutable transactions, maker/checker payout approvals, and idempotent webhooks.</p></div>
          </div>
          <div className="flex gap-3.5">
            <Globe2 className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
            <div><h4 className="text-sm font-semibold text-slate-900">Low-bandwidth &amp; local-first</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">Built with React, TypeScript, Vite, Tailwind CSS, TanStack Query, Zod, and Supabase for fast regional delivery.</p></div>
          </div>
        </div>
      </section>
      <footer className="border-t border-sky-100 bg-sky-50 py-4">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-sky-500" /><span>S3 — Safe Security Service · Operating Blueprint Implementation</span></div>
        </div>
      </footer>
    </div>
  );
}







