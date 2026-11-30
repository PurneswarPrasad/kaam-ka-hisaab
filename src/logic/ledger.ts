// The worker's ledger and the wage-delay rules of the VB-G RAM G scheme.
// All amounts here are estimates from what the worker said, never official figures.
import { PaymentInfo } from './parser';

export interface Ledger {
  month?: number;
  year: number;
  daysWorked?: number;
  daysPaid?: number;
  workEndDay?: number;
  wageRate?: number;
  wageSkipped: boolean;
  payment: PaymentInfo;
  sites: string[];
}

/** Wages are due within 15 days of the muster roll closing. */
export const WAGE_DUE_DAYS = 15;
/** Compensation is counted for each day of delay beyond the 16th day. */
export const COMPENSATION_FROM_DAY = 16;
/** 0.05% of the unpaid wages per day of delay. */
export const COMPENSATION_RATE_PER_DAY = 0.0005;

export function emptyLedger(year = new Date().getFullYear()): Ledger {
  return { year, wageSkipped: false, payment: {}, sites: [] };
}

export function pendingDays(l: Ledger): number | undefined {
  if (l.daysWorked === undefined || l.daysPaid === undefined) return undefined;
  return Math.max(0, l.daysWorked - l.daysPaid);
}

function dayNumber(year: number, month: number, day: number): number {
  return Math.round(Date.UTC(year, month - 1, day) / 86400000);
}

export interface LateCheck {
  /** Days between the end of work (muster roll closing) and the payment. */
  delayDays: number;
  late: boolean;
  /** Days that earn compensation (beyond day 16). */
  compensationDays: number;
  /** Approximate compensation in rupees, if the daily wage is known. */
  compensationAmount?: number;
  paidOn: { day: number; month: number };
}

/** Compare the work end date with the payment date. Needs both dates. */
export function lateCheck(l: Ledger): LateCheck | undefined {
  const { month, workEndDay, payment } = l;
  if (month === undefined || workEndDay === undefined || payment.day === undefined) return undefined;
  let payMonth = payment.month ?? month;
  // "paid on the 5th" after work ending on the 20th means next month
  if (payment.month === undefined && payment.day < workEndDay) payMonth = (month % 12) + 1;
  const payYear = payMonth < month ? l.year + 1 : l.year;
  const delayDays = dayNumber(payYear, payMonth, payment.day) - dayNumber(l.year, month, workEndDay);
  if (delayDays < 0) return undefined;
  const late = delayDays > WAGE_DUE_DAYS;
  const compensationDays = Math.max(0, delayDays - COMPENSATION_FROM_DAY);
  const daysLate = payment.daysCovered ?? l.daysPaid;
  const compensationAmount = l.wageRate !== undefined && daysLate !== undefined
    ? round2(daysLate * l.wageRate * COMPENSATION_RATE_PER_DAY * compensationDays)
    : undefined;
  return { delayDays, late, compensationDays, compensationAmount, paidOn: { day: payment.day, month: payMonth } };
}

export function pendingAmount(l: Ledger): number | undefined {
  const p = pendingDays(l);
  if (p === undefined || l.wageRate === undefined) return undefined;
  return p * l.wageRate;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatRupees(n: number): string {
  const fixed = Number.isInteger(n) ? String(n) : n.toFixed(2);
  const [whole, frac] = fixed.split('.');
  // Indian digit grouping: 1,23,456
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `₹${rest ? `${rest},${last3}` : last3}${frac ? `.${frac}` : ''}`;
}
