export type AppRole =
  | 'worker'
  | 'pm'
  | 'company'
  | 'admin_ops'
  | 'admin_finance'
  | 'admin_trust'
  | 'admin_security'
  | 'admin_support';

export interface Profile {
  id: string;
  display_name: string;
  email: string;
  avatar_url: string | null;
  primary_language: string;
  languages: string[];
  timezone: string;
  bio: string | null;
  id_verification_status: 'pending' | 'verified' | 'rejected' | 'suspended';
  payout_setup_status: 'incomplete' | 'pending' | 'verified';
  contract_accepted_at: string | null;
  mfa_enabled: boolean;
  created_at: string;
}

export interface Organization {
  id: string;
  legal_name: string;
  display_name: string;
  website: string | null;
  contact_email: string;
  billing_address: string | null;
  gstin: string | null;
  verification_status: 'pending' | 'verified' | 'rejected' | 'suspended';
  created_at: string;
}

export interface OrgMembership {
  id: string;
  org_id: string;
  user_id: string;
  role: 'owner' | 'admin' | 'billing' | 'viewer';
  status: 'invited' | 'active' | 'suspended' | 'revoked';
  organizations?: Organization | null;
}

export interface Project {
  id: string;
  org_id: string;
  title: string;
  description: string | null;
  project_type: string;
  language_scope: string[];
  sensitivity_tier: 'standard' | 'confidential' | 'restricted';
  status:
    | 'draft'
    | 'submitted'
    | 'approved'
    | 'funded'
    | 'active'
    | 'in_review'
    | 'delivered'
    | 'closed'
    | 'paused'
    | 'cancelled';
  budget_paise: number;
  reserved_paise: number;
  spent_paise: number;
  currency: string;
  unit_rate_paise: number;
  total_target_items: number;
  quality_target_pct: number;
  rubric_version: string;
  rights_attested: boolean;
  nda_required: boolean;
  deadline_at: string | null;
  publish_at: string | null;
  manager_id: string | null;
  created_at: string;
  organizations?: { display_name: string; legal_name: string } | null;
}

export interface Batch {
  id: string;
  project_id: string;
  name: string;
  rubric_version: string;
  status: 'draft' | 'active' | 'in_review' | 'delivered' | 'paused';
  is_pilot: boolean;
  target_items: number;
  due_at: string | null;
  created_at: string;
}

export interface TaskPayload {
  prompt?: string;
  context?: string;
  response_a?: string;
  response_b?: string;
  criteria?: string[];
  exclusions?: string[];
  allowed_tools?: string;
  [key: string]: unknown;
}

export interface Task {
  id: string;
  project_id: string;
  batch_id: string;
  external_ref: string | null;
  language: string;
  rubric_version: string;
  task_type: string;
  payload: TaskPayload;
  is_gold: boolean;
  is_training: boolean;
  state: 'available' | 'leased' | 'submitted' | 'in_review' | 'accepted' | 'rework' | 'rejected' | 'disputed' | 'archived';
  unit_rate_paise: number;
  created_at: string;
}

export interface Assignment {
  id: string;
  project_id: string;
  task_id: string;
  assignee_id: string;
  slot_number: number;
  state: 'leased' | 'submitted' | 'expired' | 'released' | 'completed';
  draft_payload: Record<string, unknown> | null;
  lease_expires_at: string;
  claimed_at: string;
  completed_at: string | null;
  tasks?: Task | null;
  projects?: { title: string; rubric_version: string; unit_rate_paise: number } | null;
}

export interface Submission {
  id: string;
  project_id: string;
  task_id: string;
  assignment_id: string;
  worker_id: string;
  version: number;
  payload: Record<string, unknown>;
  idempotency_key: string;
  rubric_version: string;
  latest_verdict: 'accepted' | 'rework' | 'rejected' | 'escalated' | null;
  submitted_at: string;
  tasks?: { external_ref: string | null; language: string; payload: TaskPayload } | null;
  projects?: { title: string } | null;
}

export interface Skill {
  id: string;
  slug: string;
  name: string;
  category: string;
  language: string | null;
  description: string | null;
}

export interface UserSkill {
  id: string;
  user_id: string;
  skill_id: string;
  rubric_version: string;
  status: 'pending' | 'qualified' | 'expired' | 'failed';
  score_band: string | null;
  verified_at: string | null;
  expires_at: string | null;
  retakes_remaining: number;
  skills?: Skill | null;
}

export interface Assessment {
  id: string;
  skill_id: string;
  title: string;
  rubric_version: string;
  instructions: string;
  pass_score_pct: number;
  time_limit_minutes: number;
  permitted_retakes: number;
  is_practice: boolean;
  skills?: Skill | null;
}

export interface Invoice {
  id: string;
  org_id: string;
  project_id: string | null;
  invoice_number: string;
  amount_paise: number;
  tax_paise: number;
  currency: string;
  status: 'draft' | 'issued' | 'paid' | 'overdue' | 'refunded' | 'void';
  due_at: string | null;
  paid_at: string | null;
  created_at: string;
  projects?: { title: string } | null;
}

export interface Payout {
  id: string;
  payout_batch_id: string | null;
  worker_id: string;
  project_id: string | null;
  submission_id: string | null;
  amount_paise: number;
  currency: string;
  state: 'pending_review' | 'payable' | 'processing' | 'paid' | 'failed' | 'cancelled';
  provider_reference: string | null;
  idempotency_key: string;
  reconciled_at: string | null;
  created_at: string;
  projects?: { title: string } | null;
}

export interface PayoutBatch {
  id: string;
  batch_code: string;
  total_amount_paise: number;
  currency: string;
  status: 'draft' | 'pending_approval' | 'approved' | 'processing' | 'reconciled' | 'failed';
  prepared_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  cutoff_at: string | null;
  created_at: string;
}

export interface Dispute {
  id: string;
  project_id: string;
  submission_id: string;
  raised_by: string;
  reason: string;
  status: 'open' | 'under_review' | 'resolved_upheld' | 'resolved_overturned';
  resolution_notes: string | null;
  created_at: string;
  projects?: { title: string } | null;
}

export interface SupportTicket {
  id: string;
  user_id: string;
  org_id: string | null;
  project_id: string | null;
  category: string;
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  created_at: string;
}

export interface AuditEvent {
  id: string;
  scope: string;
  actor_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ExportRecord {
  id: string;
  org_id: string;
  project_id: string;
  batch_id: string | null;
  object_key: string;
  manifest: Record<string, unknown>;
  item_count: number;
  status: 'generating' | 'ready' | 'failed' | 'expired';
  created_at: string;
  projects?: { title: string } | null;
}

export interface LedgerEntry {
  id: string;
  transaction_id: string;
  account_id: string;
  direction: 'debit' | 'credit';
  amount_paise: number;
  currency: string;
  created_at: string;
  ledger_accounts?: { code: string; name: string } | null;
  ledger_transactions?: { source_type: string; description: string } | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  read_at: string | null;
  created_at: string;
}
