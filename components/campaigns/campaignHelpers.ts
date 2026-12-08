import { DateTime } from 'luxon';
import type { Campaign, CampaignPerson } from '../../hooks/useCampaigns';
import { attrValues } from '../../lib/campaigns/parseRoster';

// ─── Types ────────────────────────────────────────────────────────────────────

export type TabKey = 'summary' | 'missing' | 'submitted' | 'not_in_group' | 'needs_review' | 'excluded';

export const TABS: { key: TabKey; label: string; statusKey: string }[] = [
  { key: 'missing',       label: 'Unsubmitted',    statusKey: 'missing' },
  { key: 'submitted',     label: 'Submitted',      statusKey: 'submitted' },
  { key: 'not_in_group',  label: 'Not in Group',   statusKey: 'submitted_not_in_group' },
  { key: 'needs_review',  label: 'Review Matches', statusKey: 'needs_review' },
  { key: 'excluded',      label: 'Off-boarded',    statusKey: 'excluded' },
];

export const VARIABLES = ['{{first_name}}', '{{form_link}}', '{{campaign_name}}', '{{due_date}}'];

export const inputCls = 'w-full bg-zinc-700 border border-zinc-600 text-white placeholder-slate-400 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors';

// Sentinel dimension for the CCB source-group name (CCB-group campaigns).
// Pasted rosters expose their own free-form columns (attributes) as dimensions.
export const SOURCE_DIM = '__source_group__';
// Sentinel dimension for event check-in status (campaigns with CCB events).
export const ATTENDED_DIM = '__attended__';

// A person can belong to several values of one dimension (e.g. multiple teams),
// so grouping works on the set of values, not a single string.
export function groupValuesOf(p: CampaignPerson, dim: string | null): string[] {
  if (!dim) return [];
  if (dim === SOURCE_DIM) return p.source_group_name ? [p.source_group_name] : [];
  return attrValues(p.attributes?.[dim]);
}

// Editable draft for a person's row (inline editor). Attribute values are edited
// as text; multiple values are shown/entered separated by "; ".
export type PersonDraft = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  note: string;
  // The date the person was contacted, as 'yyyy-MM-dd' ('' = not contacted).
  contacted_at: string;
  attributes: Record<string, string>;
};

export const STATUS_LABELS: Record<string, string> = {
  submitted: 'Submitted',
  missing: 'Unsubmitted',
  submitted_not_in_group: 'Not in Group',
  needs_review: 'Needs Review',
  contacted: 'Contacted',
  expected: 'Expected',
  excluded: 'Off-boarded',
};

// Status pill colors, keyed by the tab a person lands on.
export const STATUS_BADGES: Record<TabKey, string> = {
  summary: '',
  missing: 'bg-red-500/15 text-red-400',
  submitted: 'bg-green-500/15 text-green-400',
  not_in_group: 'bg-slate-500/20 text-slate-400',
  needs_review: 'bg-amber-500/15 text-amber-400',
  excluded: 'bg-zinc-500/20 text-zinc-400',
};

// Quote a CSV cell only when it contains a comma, quote, or newline.
export function csvCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Pull the Yes/No RSVP answer out of a CCB form submission. The RSVP question is
// the one whose title mentions attending/RSVP (distinct from e.g. a commitments
// agreement). Returns null when the form has no such question.
export function rsvpAnswer(formData: Record<string, unknown> | null): 'yes' | 'no' | null {
  if (!formData) return null;
  const answers = (formData as { answers?: { title?: unknown; choice?: unknown } }).answers;
  if (!answers) return null;
  const titles = Array.isArray(answers.title) ? answers.title : answers.title != null ? [answers.title] : [];
  const choices = Array.isArray(answers.choice) ? answers.choice : answers.choice != null ? [answers.choice] : [];
  const idx = titles.findIndex((t: unknown) => /\b(attend|rsvp)\b|will you be able/i.test(String(t)));
  if (idx < 0) return null;
  const choice = choices[idx] as { '#text'?: unknown } | string | undefined;
  const text = choice && typeof choice === 'object' ? choice['#text'] : choice;
  const v = String(text ?? '').trim().toLowerCase();
  if (v.startsWith('yes')) return 'yes';
  if (v.startsWith('no')) return 'no';
  return null;
}

// Tidy a CCB form question into a short filter label: drop a leading "(Optional)",
// a trailing "(… Campus)", and any "– long description", and collapse the
// campus-specific RSVP question to a single "Attending".
export function cleanQuestionLabel(title: unknown): string {
  let t = String(title ?? '');
  t = t.replace(/^\(optional\)\s*/i, '');
  t = t.replace(/\s*\([^)]*\)\s*$/, '');
  t = t.split(/\s[–—-]\s/)[0];
  t = t.replace(/[?:]\s*$/, '').trim();
  if (/\battend\b|\brsvp\b|will you be able/i.test(t)) return 'Attending';
  return t;
}

// Map a CCB form submission to { question label -> answer(s) } so each question
// can become a filter. Answers come from `choice` (or free-text `answer_value`).
export function formAnswersOf(formData: Record<string, unknown> | null): Record<string, string | string[]> {
  if (!formData) return {};
  const answers = (formData as { answers?: { title?: unknown; choice?: unknown; answer_value?: unknown } }).answers;
  if (!answers) return {};
  const arr = (x: unknown) => (Array.isArray(x) ? x : x != null ? [x] : []);
  const titles = arr(answers.title);
  const choices = arr(answers.choice);
  const values = arr(answers.answer_value);
  const out: Record<string, string | string[]> = {};
  for (let i = 0; i < titles.length; i++) {
    const label = cleanQuestionLabel(titles[i]);
    if (!label) continue;
    const ch = choices[i] as { '#text'?: unknown } | string | undefined;
    const choiceText = ch && typeof ch === 'object' ? ch['#text'] : ch;
    const val = String(choiceText ?? values[i] ?? '').trim();
    if (!val) continue;
    const existing = out[label];
    if (existing == null) out[label] = val;
    else {
      const list = Array.isArray(existing) ? existing : [existing];
      if (!list.includes(val)) list.push(val);
      out[label] = list;
    }
  }
  return out;
}

export type SummaryCell = { invited: number; responded: number; yes: number; no: number; attended: number };

// Roll up invited people by one column's values (a multi-value person counts under
// each of their values; the total row counts each person once).
export function summaryRows(people: CampaignPerson[], dimKey: string): { total: SummaryCell; rows: ({ value: string } & SummaryCell)[] } {
  const invited = people.filter(p => p.in_group);
  const total: SummaryCell = { invited: 0, responded: 0, yes: 0, no: 0, attended: 0 };
  const byVal = new Map<string, SummaryCell>();
  for (const p of invited) {
    const responded = p.in_form;
    const rsvp = responded ? rsvpAnswer(p.form_response_data) : null;
    total.invited++;
    if (responded) { total.responded++; if (rsvp === 'yes') total.yes++; else if (rsvp === 'no') total.no++; }
    if (p.attended) total.attended++;
    for (const v of groupValuesOf(p, dimKey)) {
      let row = byVal.get(v);
      if (!row) { row = { invited: 0, responded: 0, yes: 0, no: 0, attended: 0 }; byVal.set(v, row); }
      row.invited++;
      if (responded) { row.responded++; if (rsvp === 'yes') row.yes++; else if (rsvp === 'no') row.no++; }
      if (p.attended) row.attended++;
    }
  }
  const rows = Array.from(byVal.entries())
    .map(([value, s]) => ({ value, ...s }))
    .sort((a, b) => a.value.localeCompare(b.value));
  return { total, rows };
}

export function resolveMessage(template: string, person: CampaignPerson, campaign: Campaign): string {
  const due = campaign.due_date
    ? DateTime.fromISO(campaign.due_date).toFormat('MMMM d')
    : '';
  return template
    .replace(/\{\{first_name\}\}/g, person.first_name || '')
    .replace(/\{\{form_link\}\}/g, campaign.form_link || '')
    .replace(/\{\{campaign_name\}\}/g, campaign.name || '')
    .replace(/\{\{due_date\}\}/g, due);
}

export function formatDate(iso: string | null) {
  if (!iso) return '—';
  return DateTime.fromISO(iso).toFormat('MMM d, yyyy');
}

export function pctColor(pct: number | null) {
  if (pct === null) return 'text-slate-500';
  if (pct >= 80) return 'text-green-400';
  if (pct >= 50) return 'text-amber-400';
  return 'text-red-400';
}

export function bestPhone(p: CampaignPerson) {
  return p.mobile_phone || p.phone || '';
}

export function formatValue(v: unknown, depth = 0): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (depth > 2) return '';
  if (Array.isArray(v)) return v.map(item => formatValue(item, depth + 1)).filter(Boolean).join(', ');
  const rec = v as Record<string, unknown>;
  if ('#text' in rec) return String(rec['#text']);
  const leaves = Object.entries(rec)
    .filter(([k]) => !k.startsWith('@_'))
    .map(([, val]) => formatValue(val, depth + 1))
    .filter(Boolean);
  return leaves.join(' | ');
}
