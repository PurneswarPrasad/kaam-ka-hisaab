// Rule-based understanding of what a worker says. Works with no AI key:
// it tokenises Hinglish or Devanagari speech, turns number words into numbers,
// then decides what each number means from the words around it.
import {
  CONFUSABLE, DEVANAGARI, KW, MONTHS, MULTIPLIERS, NUMBER_WORDS, SITES, foldDevanagari,
} from './lexicon';

export type Field = 'month' | 'daysWorked' | 'daysPaid' | 'workEndDay' | 'payDay' | 'wageRate' | 'weeks';

export interface PaymentInfo {
  day?: number;
  month?: number;
  amount?: number;
  daysCovered?: number;
}

export interface Parsed {
  month?: number;
  daysWorked?: number;
  daysPaid?: number;
  workEndDay?: number;
  wageRate?: number;
  payment: PaymentInfo;
  sites: string[];
  /** "8 din" with no work/pay word nearby; the conversation decides what it is. */
  unsensedDays?: number;
  /** Days given as weeks ("do hafte" = 12 working days). */
  weeksAsDays?: number;
  /** "X nahi, Y tha" style correction: replace value `from` with `to`. */
  correction?: { from: number; to: number };
  /** A number with no words around it that tell us what it is. */
  bareNumbers: number[];
  yes: boolean;
  no: boolean;
  skip: boolean;
  outOfScope: boolean;
  restart: boolean;
  choice?: 0 | 1;
  /** True when nothing at all was understood. */
  empty: boolean;
}

export type Token = { kind: 'word'; w: string } | { kind: 'num'; n: number };

/** Working days in one VB-G RAM G week (six-day week). */
export const DAYS_PER_WEEK = 6;

export function normalise(text: string): string[] {
  let s = foldDevanagari(text.toLowerCase());
  s = s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  s = s.replace(/₹/g, ' rs ');
  s = s.replace(/(\d)([a-z\u0900-\u097f])/g, '$1 $2').replace(/([a-z\u0900-\u097f])(\d)/g, '$1 $2');
  const raw = s.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  const out: string[] = [];
  for (const t of raw) {
    const mapped = DEVANAGARI[t] ?? t;
    // "20 th", "20 ve" -> drop ordinal suffixes split off above
    if (/^(st|nd|rd|th|ve|vi|va|wa|wi)$/.test(mapped) && out.length && /^\d+$/.test(out[out.length - 1])) continue;
    out.push(mapped);
  }
  return out;
}

/** Turn words into tokens, folding "do sau pachas" into 250 and "12" into 12. */
export function tokenise(text: string): Token[] {
  const words = normalise(text);
  const tokens: Token[] = [];
  let acc: number | null = null; // running total for compound numbers
  let part: number | null = null;
  const flush = () => {
    if (acc !== null || part !== null) tokens.push({ kind: 'num', n: (acc ?? 0) + (part ?? 0) });
    acc = null;
    part = null;
  };
  for (const w of words) {
    const digit = /^\d+$/.test(w) ? Number(w) : undefined;
    const value = digit ?? NUMBER_WORDS[w];
    const mult = MULTIPLIERS[w];
    if (mult !== undefined) {
      // "do sau" -> 200, "sau" alone -> 100
      acc = (acc ?? 0) + (part ?? 1) * mult;
      part = null;
    } else if (value !== undefined) {
      // a second plain number starts a new number, unless it completes "do sau pachas"
      if (part !== null || (acc !== null && value >= 100)) flush();
      part = value;
    } else {
      flush();
      tokens.push({ kind: 'word', w });
    }
  }
  flush();
  return tokens;
}

const isWord = (t: Token | undefined, set: Set<string>) => !!t && t.kind === 'word' && set.has(t.w);
const isMonth = (t: Token | undefined) => !!t && t.kind === 'word' && MONTHS[t.w] !== undefined;

/** Words after token i, up to `max`, stopping at the next number. */
function after(tokens: Token[], i: number, max: number): string[] {
  const out: string[] = [];
  for (let j = i + 1; j < tokens.length && out.length < max; j++) {
    const t = tokens[j];
    if (t.kind === 'num') break;
    out.push(t.w);
  }
  return out;
}

/** Words before token i (nearest first), up to `max`, stopping at the previous number. */
function before(tokens: Token[], i: number, max: number): string[] {
  const out: string[] = [];
  for (let j = i - 1; j >= 0 && out.length < max; j--) {
    const t = tokens[j];
    if (t.kind === 'num') break;
    out.push(t.w);
  }
  return out;
}

/** First of work/pay keywords found in a word list, in order. */
function firstSense(words: string[]): 'work' | 'pay' | undefined {
  for (const w of words) {
    if (KW.pay.has(w)) return 'pay';
    if (KW.work.has(w)) return 'work';
  }
  return undefined;
}

export function parseUtterance(text: string): Parsed {
  const tokens = tokenise(text);
  const words = tokens.filter((t) => t.kind === 'word').map((t) => (t as { w: string }).w);
  const has = (set: Set<string>) => words.some((w) => set.has(w));
  const joined = ` ${words.join(' ')} `;

  const p: Parsed = {
    payment: {}, sites: [], bareNumbers: [], yes: false, no: false, skip: false,
    outOfScope: false, restart: false, empty: false,
  };

  // Intents
  p.skip = /( pata nahi | nahi pata | maloom nahi | malum nahi | nahi maloom | skip | chhodo | chodo )/.test(joined);
  p.outOfScope = has(KW.outOfScope) || / bank (ka |mein |me )?(paisa )?(balance|check)/.test(joined);
  p.restart = /( dobara shuru | phir se shuru | start over | naya hisaab | restart )/.test(joined);
  const negated = has(KW.no);
  p.no = negated && !p.skip;
  p.yes = !negated && has(KW.yes);
  if (has(KW.first)) p.choice = 0;
  if (has(KW.second)) p.choice = 1;

  for (const w of words) {
    const site = SITES[w];
    if (site && !p.sites.includes(site)) p.sites.push(site);
  }

  // "X nahi (,) Y tha" -> correction
  for (let i = 0; i < tokens.length - 2; i++) {
    const a = tokens[i];
    if (a.kind !== 'num') continue;
    const mid = after(tokens, i, 3);
    const next = tokens[i + 1 + mid.length];
    if (mid.length && mid.some((w) => KW.no.has(w)) && next && next.kind === 'num') {
      p.correction = { from: a.n, to: next.n };
      break;
    }
  }

  // Month of work: first month word that is not a payment date like "20 October"
  tokens.forEach((t, i) => {
    if (!isMonth(t)) return;
    const prev = tokens[i - 1];
    if (prev && prev.kind === 'num') return;
    if (p.month === undefined) p.month = MONTHS[(t as { w: string }).w];
  });

  tokens.forEach((t, i) => {
    if (t.kind !== 'num' || (p.correction && (t.n === p.correction.from || t.n === p.correction.to))) return;
    const n = t.n;
    const aft = after(tokens, i, 4);
    const bef = before(tokens, i, 4);
    const near = [...aft.slice(0, 2), ...bef.slice(0, 2)];

    // Money: "250 rupaye", "rs 250", "mazdoori 250"
    if (near.some((w) => KW.money.has(w)) || bef.slice(0, 2).some((w) => KW.wage.has(w))) {
      if ([...aft, ...bef].some((w) => KW.wage.has(w)) || aft.includes('roz')) p.wageRate = n;
      else if (firstSense([...aft, ...bef]) === 'pay' || p.payment.day !== undefined) p.payment.amount = n;
      else p.wageRate = n;
      return;
    }
    // Range start: "1 se 14 tarikh tak"
    if (aft[0] === 'se') return;
    // Dates: "20 tarikh", "tarikh 20", "20 October"
    const nextTok = tokens[i + 1];
    if (KW.date.has(aft[0] ?? '') || KW.date.has(bef[0] ?? '') || isMonth(nextTok)) {
      const endish = aft.slice(0, 4).some((w) => KW.end.has(w)) || bef.slice(0, 3).some((w) => KW.end.has(w));
      if (n >= 1 && n <= 31) {
        if (endish && !aft.slice(0, 4).some((w) => KW.pay.has(w))) p.workEndDay = n;
        else {
          p.payment.day = n;
          if (isMonth(nextTok)) p.payment.month = MONTHS[(nextTok as { w: string }).w];
        }
      }
      return;
    }
    // Weeks: "ek hafte ka", "do hafte"
    if (KW.week.has(aft[0] ?? '')) {
      p.weeksAsDays = Math.round(n * DAYS_PER_WEEK);
      return;
    }
    // "ek din ki mazdoori ..." is about the wage, not a day count
    if (aft.slice(0, 3).some((w) => KW.wage.has(w)) && !firstSense(aft)) return;
    // Days: "12 din kaam kiya", "paisa sirf 8 din ka aaya"
    if (aft.slice(0, 2).some((w) => KW.day.has(w)) || KW.day.has(bef[0] ?? '')) {
      const sense = firstSense(aft) ?? firstSense(bef);
      if (sense === 'pay') p.daysPaid = n;
      else if (sense === 'work') p.daysWorked = n;
      else p.unsensedDays = n;
      return;
    }
    p.bareNumbers.push(n);
  });

  p.empty = !p.yes && !p.no && !p.skip && !p.outOfScope && !p.restart && p.choice === undefined
    && p.month === undefined && p.daysWorked === undefined && p.daysPaid === undefined
    && p.workEndDay === undefined && p.wageRate === undefined && p.weeksAsDays === undefined
    && p.unsensedDays === undefined
    && p.payment.day === undefined && p.payment.amount === undefined && !p.correction
    && p.bareNumbers.length === 0 && p.sites.length === 0;
  return p;
}

/** If a number looks like a classic mishearing (baarah/bees), return the other reading. */
export function confusableWith(n: number): number | undefined {
  return CONFUSABLE[n];
}
