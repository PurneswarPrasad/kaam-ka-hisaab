// Turns the optional LLM extraction (server /api/extract) back into a plain Hinglish
// sentence, so the same rule-based conversation logic handles both paths.
import { MONTH_NAMES } from './lexicon';

export interface LlmLedger {
  month?: number | null;
  days_worked?: number | null;
  days_paid?: number | null;
  work_end_day?: number | null;
  wage_rate?: number | null;
  worksites?: string[] | null;
  payments?: { date_day?: number | null; date_month?: number | null; amount?: number | null; days_covered?: number | null }[] | null;
}

const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

export function llmToUtterance(d: LlmLedger): string {
  const parts: string[] = [];
  if (ok(d.month) && d.month >= 1 && d.month <= 12) parts.push(`${MONTH_NAMES[d.month]} mein`);
  if (ok(d.work_end_day)) parts.push(`${d.work_end_day} tarikh tak`);
  if (ok(d.days_worked)) parts.push(`${d.days_worked} din kaam kiya`);
  if (d.worksites?.length) parts.push(`${d.worksites.join(' aur ')} pe`);
  if (ok(d.days_paid)) parts.push(`, ${d.days_paid} din ka paisa mila`);
  const pay = d.payments?.find((p) => ok(p.date_day));
  if (pay && ok(pay.date_day)) {
    parts.push(pay.date_month && pay.date_month >= 1 && pay.date_month <= 12
      ? `, paisa ${pay.date_day} ${MONTH_NAMES[pay.date_month]} ko aaya`
      : `, paisa ${pay.date_day} tarikh ko aaya`);
  }
  if (ok(d.wage_rate)) parts.push(`, mazdoori ${d.wage_rate} rupaye`);
  return parts.join(' ').replace(/\s+,/g, ',').trim();
}
