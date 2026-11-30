// Turns the optional LLM extraction (server /api/extract, Sarvam-105B) back into a plain
// Hinglish sentence, so the same rule-based conversation logic (and its read-back and
// confirmation step) handles both paths. The LLM never writes to the ledger directly.
import { MONTH_NAMES } from './lexicon';

export interface LlmLedger {
  month?: number | null;
  days_worked?: number | null;
  days_paid?: number | null;
  work_end_day?: number | null;
  pay_day?: number | null;
  pay_month?: number | null;
  pay_amount?: number | null;
  wage_rate?: number | null;
  worksites?: string[] | null;
  /** Older array shape, still accepted. */
  payments?: { date_day?: number | null; date_month?: number | null; amount?: number | null; days_covered?: number | null }[] | null;
}

const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const isDay = (n: unknown): n is number => num(n) && Number.isInteger(n) && n >= 1 && n <= 31;
const isMonth = (n: unknown): n is number => num(n) && Number.isInteger(n) && n >= 1 && n <= 12;

export function llmToUtterance(d: LlmLedger): string {
  const legacy = d.payments?.find((p) => isDay(p.date_day) || num(p.amount));
  const payDay = d.pay_day ?? legacy?.date_day;
  const payMonth = d.pay_month ?? legacy?.date_month;
  const payAmount = d.pay_amount ?? legacy?.amount;
  let daysPaid = d.days_paid ?? legacy?.days_covered;
  // "1500 rupaye aaye, roz ke 250" -> 6 days paid
  if (!num(daysPaid) && num(payAmount) && num(d.wage_rate) && d.wage_rate > 0 && Number.isInteger(payAmount / d.wage_rate)) {
    daysPaid = payAmount / d.wage_rate;
  }
  const parts: string[] = [];
  if (isMonth(d.month)) parts.push(`${MONTH_NAMES[d.month]} mein`);
  if (isDay(d.work_end_day)) parts.push(`${d.work_end_day} tarikh tak`);
  if (num(d.days_worked) && d.days_worked <= 62) parts.push(`${Math.round(d.days_worked)} din kaam kiya`);
  const sites = (d.worksites ?? []).filter((s) => typeof s === 'string' && s.trim()).slice(0, 3);
  if (sites.length) parts.push(`${sites.join(' aur ')} pe`);
  if (num(daysPaid) && daysPaid <= 62) parts.push(`, ${Math.round(daysPaid)} din ka paisa mila`);
  if (isDay(payDay)) {
    parts.push(isMonth(payMonth) ? `, paisa ${payDay} ${MONTH_NAMES[payMonth]} ko aaya` : `, paisa ${payDay} tarikh ko aaya`);
  }
  if (num(d.wage_rate) && d.wage_rate > 0) parts.push(`, mazdoori ${d.wage_rate} rupaye roz`);
  return parts.join(' ').replace(/\s+,/g, ',').replace(/^,\s*/, '').trim();
}
