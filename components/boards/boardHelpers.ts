import { DateTime } from 'luxon';

/* ═══════════════════════════════════════════════════════════
   Column color palette — each column gets a distinct color
   ═══════════════════════════════════════════════════════════ */
export const COLUMN_COLORS = [
  '#6366f1', // indigo
  '#22c55e', // green
  '#f59e0b', // amber
  '#ef4444', // red
  '#3b82f6', // blue
  '#ec4899', // pink
  '#14b8a6', // teal
  '#f97316', // orange
  '#a855f7', // purple
  '#06b6d4', // cyan
  '#84cc16', // lime
  '#e11d48', // rose
];

/* ── Time formatting helper ── */
export const formatTime12 = (t?: string) => {
  if (!t) return '';
  const m = t.match(/^(\d{1,2}):?(\d{2})?$/);
  if (!m) return t;
  const h = parseInt(m[1], 10);
  const min = m[2] || '00';
  if (h === 0) return `12:${min} AM`;
  if (h === 12) return `12:${min} PM`;
  if (h > 12) return `${h - 12}:${min} PM`;
  return `${h}:${min} AM`;
};

/* Next business day (Mon–Thu). Advances from the given date,
   or from today when no date is set. */
export function nextBusinessDay(fromDate: string | null | undefined): string {
  const base = fromDate ? DateTime.fromISO(fromDate) : DateTime.now().startOf('day');
  let next = base.plus({ days: 1 });
  while (next.weekday > 4) {
    next = next.plus({ days: 1 });
  }
  return next.toISODate()!;
}

export const LABEL_COLORS: { hex: string; name: string }[] = [
  { hex: '#ef4444', name: 'Red' },
  { hex: '#f97316', name: 'Orange' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#eab308', name: 'Yellow' },
  { hex: '#84cc16', name: 'Lime' },
  { hex: '#22c55e', name: 'Green' },
  { hex: '#14b8a6', name: 'Teal' },
  { hex: '#06b6d4', name: 'Cyan' },
  { hex: '#0ea5e9', name: 'Sky' },
  { hex: '#3b82f6', name: 'Blue' },
  { hex: '#6366f1', name: 'Indigo' },
  { hex: '#8b5cf6', name: 'Violet' },
  { hex: '#a855f7', name: 'Purple' },
  { hex: '#d946ef', name: 'Fuchsia' },
  { hex: '#ec4899', name: 'Pink' },
  { hex: '#f43f5e', name: 'Rose' },
  { hex: '#78716c', name: 'Stone' },
  { hex: '#71717a', name: 'Slate' },
];

export interface CcbEventImportPerson {
  ccbId: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  mobilePhone: string;
  created: string;
  attendedDate: string | null;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* Phone/email go in as plain text — CardDetailModal extracts them into
   Call / Text / Email action chips automatically. */
export function buildCcbEventCardDescription(p: CcbEventImportPerson, eventName: string): string {
  const attended = p.attendedDate ? DateTime.fromISO(p.attendedDate).toFormat('cccc, LLLL d') : '';
  const phone = p.mobilePhone || p.phone;
  const lines = [
    eventName && `Event: ${eventName}${attended ? ` (${attended})` : ''}`,
    phone && `Phone: ${phone}`,
    p.email && `Email: ${p.email}`,
    p.created && `CCB profile created: ${DateTime.fromISO(p.created).toFormat('LLL d, yyyy')}`,
  ].filter(Boolean) as string[];
  return lines.map(l => `<p>${escapeHtml(l)}</p>`).join('');
}
