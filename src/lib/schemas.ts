import { z } from 'zod';

export const projectBriefSchema = z.object({
  org_id: z.string().uuid('Select an organization'),
  title: z.string().min(4, 'Title must be at least 4 characters').max(140),
  description: z.string().min(10, 'Describe scope, dataset, and success criteria').max(2000),
  project_type: z.enum([
    'ai_response_evaluation',
    'factuality_check',
    'text_classification',
    'sentiment_labeling',
    'multilingual_qa',
  ]),
  language_scope: z.array(z.string()).min(1, 'Select at least one language'),
  sensitivity_tier: z.enum(['standard', 'confidential', 'restricted']),
  total_target_items: z.coerce.number().int().min(10, 'Minimum pilot size is 10 items').max(500000),
  unit_rate_inr: z.coerce.number().min(1, 'Rate per task must be at least ₹1').max(50000),
  quality_target_pct: z.coerce.number().min(70).max(100),
  deadline_at: z.string().optional(),
  rights_attested: z.literal(true, {
    errorMap: () => ({ message: 'You must attest data rights and sensitivity compliance' }),
  }),
});

export type ProjectBriefInput = z.infer<typeof projectBriefSchema>;

export const taskSubmissionSchema = z.object({
  preferred_response: z.enum(['A', 'B', 'tie']),
  confidence: z.coerce.number().int().min(1).max(5),
  error_tags: z.array(z.string()).default([]),
  reason: z
    .string()
    .trim()
    .min(20, 'Provide structured reasoning of at least 20 characters'),
});

export type TaskSubmissionInput = z.infer<typeof taskSubmissionSchema>;

export const reviewDecisionSchema = z.object({
  verdict: z.enum(['accepted', 'rework', 'rejected', 'escalated']),
  reason_code: z.string().min(1, 'Select a reason code'),
  score: z.coerce.number().min(0).max(100),
  notes: z.string().trim().min(5, 'Provide clear reviewer feedback'),
});

export type ReviewDecisionInput = z.infer<typeof reviewDecisionSchema>;

export const ticketSchema = z.object({
  category: z.enum(['general', 'payout', 'quality_appeal', 'access', 'privacy_dpdp']),
  priority: z.enum(['low', 'normal', 'high', 'urgent']),
  subject: z.string().min(4, 'Subject is required').max(120),
  description: z.string().min(10, 'Describe your issue or appeal clearly').max(2000),
});

export const orgSchema = z.object({
  legal_name: z.string().min(2, 'Legal entity name is required'),
  display_name: z.string().min(2, 'Display name is required'),
  website: z.string().url('Enter a valid URL').or(z.literal('')).optional(),
  contact_email: z.string().email('Enter a valid contact email'),
  gstin: z.string().max(15).optional(),
  billing_address: z.string().max(400).optional(),
});

export const batchSchema = z.object({
  project_id: z.string().uuid(),
  name: z.string().min(3, 'Batch name is required').max(100),
  rubric_version: z.string().min(1).default('v1.0'),
  target_items: z.coerce.number().int().min(1).max(100000),
  is_pilot: z.boolean().default(false),
  due_at: z.string().optional(),
});
