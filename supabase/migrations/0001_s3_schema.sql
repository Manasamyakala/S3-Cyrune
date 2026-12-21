-- ============================================================================
-- S3 — Safe Security Service
-- Migration 0001: Core Relational Schema (PDF pages 6, 14, 15, 16, 18)
-- All monetary amounts are stored as integer minor units (paise, INR = 100 paise).
-- ============================================================================

create extension if not exists pgcrypto;

-- Private schema for RLS helper functions (not exposed via Data API)
create schema if not exists private;

-- ============================================================================
-- 1. CONTROLLED STATE ENUMS
-- ============================================================================

do $$ begin
  create type public.app_role as enum (
    'worker', 'pm', 'company', 'admin_ops', 'admin_finance', 'admin_trust', 'admin_security', 'admin_support'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.org_member_role as enum ('owner', 'admin', 'billing', 'viewer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.membership_status as enum ('invited', 'active', 'suspended', 'revoked');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.verification_status as enum ('pending', 'verified', 'rejected', 'suspended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.project_status as enum (
    'draft', 'submitted', 'approved', 'funded', 'active', 'in_review', 'delivered', 'closed', 'paused', 'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.project_member_role as enum ('manager', 'reviewer', 'contributor');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_state as enum (
    'available', 'leased', 'submitted', 'in_review', 'accepted', 'rework', 'rejected', 'disputed', 'archived'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.review_verdict as enum ('accepted', 'rework', 'rejected', 'escalated');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payout_state as enum (
    'pending_review', 'payable', 'processing', 'paid', 'failed', 'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.ledger_direction as enum ('debit', 'credit');
exception when duplicate_object then null; end $$;

-- ============================================================================
-- 2. UPDATED_AT TRIGGER HELPER
-- ============================================================================

create or replace function private.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ============================================================================
-- 3. PROFILES, TRUSTED PLATFORM ROLES, ORGANIZATIONS & MEMBERSHIPS
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text not null,
  avatar_url text,
  primary_language text not null default 'English',
  languages text[] not null default array['English'],
  timezone text not null default 'Asia/Kolkata',
  bio text,
  resume_url text,
  id_verification_status public.verification_status not null default 'pending',
  payout_setup_status text not null default 'incomplete' check (payout_setup_status in ('incomplete', 'pending', 'verified')),
  contract_accepted_at timestamptz,
  mfa_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Trusted platform roles table (NEVER stored in user-editable user_metadata)
create table if not exists public.platform_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references auth.users(id),
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, role)
);

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null,
  display_name text not null,
  website text,
  contact_email text not null,
  billing_address text,
  gstin text,
  verification_status public.verification_status not null default 'pending',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.org_memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.org_member_role not null default 'viewer',
  status public.membership_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, user_id)
);

-- ============================================================================
-- 4. SKILLS, ASSESSMENTS & ATTEMPTS
-- ============================================================================

create table if not exists public.skills (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category text not null,
  language text,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  skill_id uuid not null references public.skills(id) on delete cascade,
  rubric_version text not null default 'v1.0',
  status text not null default 'pending' check (status in ('pending', 'qualified', 'expired', 'failed')),
  score_band text,
  verified_at timestamptz,
  expires_at timestamptz,
  retakes_remaining integer not null default 2 check (retakes_remaining >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, skill_id)
);

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  skill_id uuid not null references public.skills(id) on delete cascade,
  title text not null,
  rubric_version text not null default 'v1.0',
  instructions text not null,
  pass_score_pct integer not null default 80 check (pass_score_pct between 0 and 100),
  time_limit_minutes integer not null default 20 check (time_limit_minutes > 0),
  permitted_retakes integer not null default 2 check (permitted_retakes >= 0),
  is_practice boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  responses jsonb not null default '{}'::jsonb,
  score_pct numeric(5,2),
  passed boolean,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'graded')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 5. PROJECTS, MEMBERS & IMMUTABLE TERMS
-- ============================================================================

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  description text,
  project_type text not null default 'ai_response_evaluation',
  language_scope text[] not null default array['English'],
  sensitivity_tier text not null default 'standard' check (sensitivity_tier in ('standard', 'confidential', 'restricted')),
  status public.project_status not null default 'draft',
  budget_paise bigint not null default 0 check (budget_paise >= 0),
  reserved_paise bigint not null default 0 check (reserved_paise >= 0),
  spent_paise bigint not null default 0 check (spent_paise >= 0),
  currency text not null default 'INR',
  unit_rate_paise bigint not null default 0 check (unit_rate_paise >= 0),
  total_target_items integer not null default 0 check (total_target_items >= 0),
  quality_target_pct numeric(5,2) not null default 95.00,
  rubric_version text not null default 'v1.0',
  rights_attested boolean not null default false,
  nda_required boolean not null default true,
  deadline_at timestamptz,
  publish_at timestamptz,
  manager_id uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.project_member_role not null,
  status public.membership_status not null default 'active',
  task_cap integer,
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, user_id, role)
);

create table if not exists public.project_terms (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  version integer not null default 1,
  unit_rate_paise bigint not null check (unit_rate_paise >= 0),
  client_unit_price_paise bigint not null check (client_unit_price_paise >= 0),
  currency text not null default 'INR',
  approval_window_days integer not null default 7 check (approval_window_days >= 1),
  revision_limit integer not null default 2 check (revision_limit >= 0),
  double_review_pct numeric(5,2) not null default 20.00,
  cancellation_terms text,
  locked_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (project_id, version)
);

-- ============================================================================
-- 6. BATCHES, TASKS & ASSIGNMENTS (ATOMIC LEASES)
-- ============================================================================

create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  rubric_version text not null default 'v1.0',
  status text not null default 'draft' check (status in ('draft', 'active', 'in_review', 'delivered', 'paused')),
  is_pilot boolean not null default false,
  target_items integer not null default 0 check (target_items >= 0),
  due_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  batch_id uuid not null references public.batches(id) on delete cascade,
  external_ref text,
  language text not null default 'English',
  rubric_version text not null default 'v1.0',
  task_type text not null default 'ai_response_comparison',
  payload jsonb not null,
  is_gold boolean not null default false,
  is_training boolean not null default false,
  state public.task_state not null default 'available',
  unit_rate_paise bigint not null default 0 check (unit_rate_paise >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  assignee_id uuid not null references auth.users(id) on delete cascade,
  slot_number integer not null default 1,
  state text not null default 'leased' check (state in ('leased', 'submitted', 'expired', 'released', 'completed')),
  draft_payload jsonb,
  lease_expires_at timestamptz not null,
  claimed_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enforce at most one active lease per task slot
create unique index if not exists idx_assignments_unique_active_slot
  on public.assignments (task_id, slot_number)
  where state = 'leased';

-- ============================================================================
-- 7. SUBMISSIONS, REVIEWS & DISPUTES (IMMUTABLE REVIEW HISTORY)
-- ============================================================================

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  worker_id uuid not null references auth.users(id) on delete cascade,
  version integer not null default 1,
  payload jsonb not null,
  idempotency_key text not null unique,
  rubric_version text not null default 'v1.0',
  latest_verdict public.review_verdict,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  submission_id uuid not null references public.submissions(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  verdict public.review_verdict not null,
  reason_code text,
  notes text,
  score numeric(5,2),
  is_blind boolean not null default true,
  reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.disputes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  submission_id uuid not null references public.submissions(id) on delete cascade,
  raised_by uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'under_review', 'resolved_upheld', 'resolved_overturned')),
  resolution_notes text,
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 8. DOCUMENTS, GUIDELINES & EXPORTS
-- ============================================================================

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  title text not null,
  object_key text not null,
  classification text not null default 'internal',
  scan_status text not null default 'pending' check (scan_status in ('pending', 'clean', 'quarantined', 'rejected')),
  content_checksum text,
  version integer not null default 1,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.guidelines (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  rubric_version text not null default 'v1.0',
  title text not null,
  content_md text not null,
  published_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.exports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete set null,
  object_key text not null,
  manifest jsonb not null default '{}'::jsonb,
  item_count integer not null default 0,
  status text not null default 'ready' check (status in ('generating', 'ready', 'failed', 'expired')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 9. CLIENT ORDERS, PAYMENT EVENTS & INVOICES
-- ============================================================================

create table if not exists public.client_orders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  external_order_id text not null unique,
  amount_paise bigint not null check (amount_paise >= 0),
  currency text not null default 'INR',
  status text not null default 'created' check (status in ('created', 'pending', 'paid', 'failed', 'refunded')),
  provider text not null default 'razorpay',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'razorpay',
  provider_event_id text not null unique,
  event_type text not null,
  signature_valid boolean not null default false,
  payload jsonb not null,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  invoice_number text not null unique,
  amount_paise bigint not null check (amount_paise >= 0),
  tax_paise bigint not null default 0 check (tax_paise >= 0),
  currency text not null default 'INR',
  status text not null default 'issued' check (status in ('draft', 'issued', 'paid', 'overdue', 'refunded', 'void')),
  due_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 10. BALANCED DOUBLE-ENTRY LEDGER (INTEGER PAISE, IMMUTABLE)
-- ============================================================================

create table if not exists public.ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  account_type text not null check (account_type in ('asset', 'liability', 'revenue', 'expense')),
  owner_user_id uuid references auth.users(id),
  currency text not null default 'INR',
  created_at timestamptz not null default now()
);

create table if not exists public.ledger_transactions (
  id uuid primary key default gen_random_uuid(),
  source_type text not null,
  source_id text not null,
  description text not null,
  currency text not null default 'INR',
  created_at timestamptz not null default now(),
  unique (source_type, source_id)
);

create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.ledger_transactions(id) on delete restrict,
  account_id uuid not null references public.ledger_accounts(id) on delete restrict,
  direction public.ledger_direction not null,
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR',
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 11. PAYOUT BATCHES, PAYOUTS & PAYOUT ATTEMPTS
-- ============================================================================

create table if not exists public.payout_batches (
  id uuid primary key default gen_random_uuid(),
  batch_code text not null unique,
  total_amount_paise bigint not null default 0 check (total_amount_paise >= 0),
  currency text not null default 'INR',
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'approved', 'processing', 'reconciled', 'failed')),
  prepared_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  cutoff_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> prepared_by)
);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  payout_batch_id uuid references public.payout_batches(id) on delete set null,
  worker_id uuid not null references auth.users(id) on delete restrict,
  project_id uuid references public.projects(id) on delete set null,
  submission_id uuid references public.submissions(id) on delete set null,
  ledger_transaction_id uuid references public.ledger_transactions(id) on delete restrict,
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR',
  state public.payout_state not null default 'payable',
  provider_reference text,
  idempotency_key text not null unique,
  reconciled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payout_attempts (
  id uuid primary key default gen_random_uuid(),
  payout_id uuid not null references public.payouts(id) on delete cascade,
  attempt_number integer not null default 1,
  provider_status text not null,
  error_code text,
  response_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 12. SUPPORT TICKETS, NOTIFICATIONS, AUDIT EVENTS & OUTBOX
-- ============================================================================

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  category text not null default 'general',
  subject text not null,
  description text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  assigned_to uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null,
  category text not null default 'system',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  scope text not null,
  actor_id uuid references auth.users(id),
  action text not null,
  resource_type text not null,
  resource_id text not null,
  request_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.outbox (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed')),
  retries integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 13. INDEXES (PERFORMANCE ON HOT FILTERS & FKs)
-- ============================================================================

create index if not exists idx_platform_roles_user on public.platform_roles (user_id) where status = 'active';
create index if not exists idx_org_memberships_user on public.org_memberships (user_id, status);
create index if not exists idx_org_memberships_org on public.org_memberships (org_id, status);
create index if not exists idx_projects_org_status on public.projects (org_id, status);
create index if not exists idx_projects_manager on public.projects (manager_id) where manager_id is not null;
create index if not exists idx_project_members_user on public.project_members (user_id, status);
create index if not exists idx_project_members_project on public.project_members (project_id, status);
create index if not exists idx_batches_project on public.batches (project_id, status);
create index if not exists idx_tasks_project_state on public.tasks (project_id, state);
create index if not exists idx_tasks_batch_state on public.tasks (batch_id, state);
create index if not exists idx_assignments_assignee_state on public.assignments (assignee_id, state);
create index if not exists idx_assignments_lease_expiry on public.assignments (lease_expires_at) where state = 'leased';
create index if not exists idx_submissions_project on public.submissions (project_id, submitted_at desc);
create index if not exists idx_submissions_worker on public.submissions (worker_id, submitted_at desc);
create index if not exists idx_reviews_submission on public.reviews (submission_id);
create index if not exists idx_disputes_project_status on public.disputes (project_id, status);
create index if not exists idx_invoices_org_status on public.invoices (org_id, status);
create index if not exists idx_payouts_worker_state on public.payouts (worker_id, state);
create index if not exists idx_payouts_batch on public.payouts (payout_batch_id);
create index if not exists idx_audit_events_created on public.audit_events (created_at desc);
create index if not exists idx_notifications_user_unread on public.notifications (user_id, read_at) where read_at is null;
create index if not exists idx_outbox_pending on public.outbox (status, next_attempt_at) where status = 'pending';

-- ============================================================================
-- 14. UPDATED_AT TRIGGERS
-- ============================================================================

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'platform_roles', 'organizations', 'org_memberships',
    'skills', 'user_skills', 'assessments', 'assessment_attempts',
    'projects', 'project_members', 'batches', 'tasks', 'assignments',
    'disputes', 'guidelines', 'client_orders', 'invoices',
    'payout_batches', 'payouts', 'support_tickets', 'outbox'
  ] loop
    execute format(
      'drop trigger if exists trg_%I_updated_at on public.%I; create trigger trg_%I_updated_at before update on public.%I for each row execute function private.set_updated_at();',
      t, t, t, t
    );
  end loop;
end $$;

-- Auto-create profile on auth.users signup (never grants elevated role)
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, 'User'), '@', 1))
  )
  on conflict (id) do nothing;

  insert into public.platform_roles (user_id, role)
  values (new.id, 'worker')
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Seed canonical system ledger accounts
insert into public.ledger_accounts (code, name, account_type, currency)
values
  ('s3_platform_expense', 'S3 Contributor & QA Expense', 'expense', 'INR'),
  ('s3_worker_payables', 'S3 Worker Payables Control', 'liability', 'INR'),
  ('s3_client_revenue', 'S3 Managed Services Revenue', 'revenue', 'INR'),
  ('s3_bank_clearing', 'S3 Bank & Payment Clearing', 'asset', 'INR')
on conflict (code) do nothing;
