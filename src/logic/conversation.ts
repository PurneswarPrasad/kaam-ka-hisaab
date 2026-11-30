// The conversation as a pure state machine: (state, what the worker said) -> new state.
// The UI only renders the state and speaks `reply`, so the whole flow is unit-testable.
import { confusableWith, parseUtterance, Parsed } from './parser';
import { emptyLedger, Ledger, pendingDays } from './ledger';
import { MONTH_NAMES } from './lexicon';
import { SAY, Say, askWeek, choice, combine, corrected, readback, summaryIntro } from './messages';

export type Stage = 'collect' | 'choice' | 'confirm' | 'wage' | 'summary';
export type Expect = 'month' | 'daysWorked' | 'daysPaid' | 'workEndDay' | 'weeks' | 'wageRate' | null;
type NumField = 'daysWorked' | 'daysPaid';

export interface Turn { who: 'app' | 'worker'; text: string }

export interface ConvState {
  stage: Stage;
  ledger: Ledger;
  expect: Expect;
  choiceOf?: { field: NumField; options: [number, number] };
  /** The question still waiting for an answer, repeated after interruptions. */
  question: Say;
  /** What the app says right now (spoken aloud and shown on screen). */
  reply: Say;
  failures: number;
  showPad: boolean;
  followUps: number;
  asked: string[];
  history: Turn[];
}

export type Input =
  | { type: 'text'; text: string }
  | { type: 'pad'; value: number }
  | { type: 'restart' };

/** At most two optional follow-up questions per session. */
export const MAX_FOLLOW_UPS = 2;
/** After this many unclear answers, big number buttons appear for that one field. */
export const FAILURES_BEFORE_PAD = 2;

export function initialState(year?: number): ConvState {
  return {
    stage: 'collect', ledger: emptyLedger(year), expect: null, question: SAY.greet, reply: SAY.greet,
    failures: 0, showPad: false, followUps: 0, asked: [], history: [{ who: 'app', text: SAY.greet.hi }],
  };
}

function say(s: ConvState, reply: Say, question: Say = reply): ConvState {
  return { ...s, reply, question, history: [...s.history, { who: 'app', text: reply.hi }] };
}

/** Copy what was understood into the ledger. Returns the fields that changed. */
function merge(s: ConvState, p: Parsed): { ledger: Ledger; changed: string[] } {
  const l: Ledger = { ...s.ledger, payment: { ...s.ledger.payment }, sites: [...s.ledger.sites] };
  const changed: string[] = [];
  const setF = (f: 'month' | 'daysWorked' | 'daysPaid' | 'workEndDay' | 'wageRate', v: number | undefined) => {
    if (v === undefined) return;
    if (f === 'month' && (v < 1 || v > 12)) return;
    l[f] = v;
    changed.push(f);
  };
  setF('month', p.month);
  setF('daysWorked', p.daysWorked);
  setF('daysPaid', p.daysPaid);
  setF('workEndDay', p.workEndDay);
  setF('wageRate', p.wageRate);
  if (p.payment.day !== undefined) { l.payment.day = p.payment.day; changed.push('payDay'); }
  if (p.payment.month !== undefined) l.payment.month = p.payment.month;
  if (p.payment.amount !== undefined) { l.payment.amount = p.payment.amount; changed.push('payAmount'); }
  for (const site of p.sites) if (!l.sites.includes(site)) l.sites.push(site);
  if (p.sites.length) changed.push('sites');

  if (p.weeksAsDays !== undefined && (s.expect === 'weeks' || s.expect === 'daysPaid' || l.daysPaid === undefined)) {
    l.payment.daysCovered = p.weeksAsDays;
    if (p.daysPaid === undefined) setF('daysPaid', p.weeksAsDays);
  }
  if (p.unsensedDays !== undefined) {
    const target: NumField = s.expect === 'daysPaid' || s.expect === 'weeks' ? 'daysPaid'
      : s.expect === 'daysWorked' ? 'daysWorked'
        : l.daysWorked === undefined ? 'daysWorked' : 'daysPaid';
    setF(target, p.unsensedDays);
  }
  const bare = p.bareNumbers[0];
  if (bare !== undefined && changed.length === 0 && s.expect) {
    if (s.expect === 'weeks') setF('daysPaid', bare);
    else if (s.expect === 'workEndDay') { if (bare >= 1 && bare <= 31) setF('workEndDay', bare); }
    else setF(s.expect, bare);
  }
  if (p.correction) {
    const f = applyCorrection(l, p.correction.from, p.correction.to, s.expect);
    if (f) changed.push(f);
  }
  return { ledger: l, changed };
}

/** "nahi, 12 nahi, 14 tha": change only the field that currently holds 12. */
function applyCorrection(l: Ledger, from: number, to: number, expect: Expect): string | undefined {
  const fields = ['daysWorked', 'daysPaid', 'wageRate', 'workEndDay'] as const;
  for (const f of fields) {
    if (l[f] === from) { l[f] = to; return f; }
  }
  if (l.payment.day === from) { l.payment.day = to; return 'payDay'; }
  if (l.month === from && to >= 1 && to <= 12) { l.month = to; return 'month'; }
  if (expect && expect !== 'weeks' && expect !== 'month') { l[expect] = to; return expect; }
  return undefined;
}

function valueOf(l: Ledger, field: string): string | number {
  switch (field) {
    case 'month': return MONTH_NAMES[l.month ?? 0];
    case 'payDay': return l.payment.day ?? '';
    default: return (l as unknown as Record<string, number>)[field] ?? '';
  }
}

/** Decide what to ask next, or read the ledger back for confirmation. */
function advance(s: ConvState, prefix?: Say): ConvState {
  const l = s.ledger;
  const ask = (q: Say, patch: Partial<ConvState>) => {
    const next = { ...s, ...patch };
    return say(next, prefix ? combine(prefix, q) : q, q);
  };
  const w = l.daysWorked;
  const p = l.daysPaid;
  // 1. Numbers that cannot be right, usually a mishearing such as baarah/bees
  if (w !== undefined && w > 31) {
    const alt = confusableWith(w);
    if (alt !== undefined && alt <= 31) {
      return ask(choice(w, alt), { stage: 'choice', choiceOf: { field: 'daysWorked', options: [w, alt] }, expect: 'daysWorked' });
    }
    return ask(SAY.askWorked, { stage: 'collect', expect: 'daysWorked' });
  }
  if (w !== undefined && p !== undefined && p > w) {
    const altP = confusableWith(p);
    if (altP !== undefined && altP <= w) {
      return ask(choice(p, altP), { stage: 'choice', choiceOf: { field: 'daysPaid', options: [p, altP] }, expect: 'daysPaid' });
    }
    const altW = confusableWith(w);
    if (altW !== undefined && altW >= p && altW <= 31) {
      return ask(choice(w, altW), { stage: 'choice', choiceOf: { field: 'daysWorked', options: [w, altW] }, expect: 'daysWorked' });
    }
    return ask(SAY.paidMoreThanWorked, { stage: 'collect', expect: 'daysWorked' });
  }
  // 2. Missing essentials
  if (l.month === undefined) return ask(SAY.askMonth, { stage: 'collect', expect: 'month' });
  if (w === undefined) return ask(SAY.askWorked, { stage: 'collect', expect: 'daysWorked' });
  if (p === undefined) {
    if (l.payment.day !== undefined && s.followUps < MAX_FOLLOW_UPS && !s.asked.includes('weeks')) {
      return ask(askWeek(l.payment.day), {
        stage: 'collect', expect: 'weeks', followUps: s.followUps + 1, asked: [...s.asked, 'weeks'],
      });
    }
    return ask(SAY.askPaid, { stage: 'collect', expect: 'daysPaid' });
  }
  // 3. Optional follow-up, only when it can change the result: was a later-month payment late?
  const payLater = l.payment.month !== undefined && l.payment.month !== l.month;
  if (l.payment.day !== undefined && l.workEndDay === undefined && payLater
    && s.followUps < MAX_FOLLOW_UPS && !s.asked.includes('workEnd')) {
    return ask(SAY.askWorkEnd, {
      stage: 'collect', expect: 'workEndDay', followUps: s.followUps + 1, asked: [...s.asked, 'workEnd'],
    });
  }
  // 4. Read everything back
  return ask(readback(l), { stage: 'confirm', expect: null, choiceOf: undefined });
}

function toSummary(s: ConvState, prefix?: Say): ConvState {
  const intro = summaryIntro(s.ledger);
  return say({ ...s, stage: 'summary', expect: null, showPad: false }, prefix ? combine(prefix, intro) : intro, SAY.summaryDone);
}

function unclear(s: ConvState): ConvState {
  const failures = s.failures + 1;
  const padable = s.stage === 'collect' || s.stage === 'choice';
  if (failures >= FAILURES_BEFORE_PAD && padable) {
    const expect: Expect = s.expect && s.expect !== 'weeks' ? s.expect : s.expect === 'weeks' ? 'daysPaid' : 'daysWorked';
    const q = expect === 'month' ? SAY.askMonth : expect === 'daysPaid' ? SAY.askPaid
      : expect === 'workEndDay' ? SAY.askWorkEnd : expect === 'wageRate' ? SAY.askWage : SAY.askWorked;
    return say({ ...s, failures, showPad: true, expect }, combine(SAY.unclearPad, q), q);
  }
  return say({ ...s, failures }, SAY.unclear, s.question);
}

const understood = (s: ConvState): ConvState => ({ ...s, failures: 0, showPad: false });

export function step(state: ConvState, input: Input): ConvState {
  if (input.type === 'restart') {
    const fresh = initialState(state.ledger.year);
    return { ...fresh, reply: combine(SAY.restart, SAY.greet) };
  }
  let s = state;
  let p: Parsed;
  if (input.type === 'pad') {
    s = { ...s, history: [...s.history, { who: 'worker', text: `[${input.value}]` }] };
    p = parseUtterance('');
    p.bareNumbers = [input.value];
    p.empty = false;
    if (s.stage === 'choice' && s.choiceOf) p.choice = undefined;
  } else {
    const text = input.text.trim();
    s = { ...s, history: [...s.history, { who: 'worker', text: text || '(…)' }] };
    p = parseUtterance(text);
  }

  if (p.restart) return step(s, { type: 'restart' });
  if (p.outOfScope) return say(s, combine(SAY.outOfScope, s.question), s.question);
  if (p.empty) return unclear(s);

  switch (s.stage) {
    case 'collect': {
      // "pata nahi" to an optional follow-up: move on without it
      if (p.skip && (s.expect === 'workEndDay' || s.expect === 'weeks')) return advance(understood(s));
      const { ledger, changed } = merge(s, p);
      if (!changed.length) return unclear(s);
      return advance(understood({ ...s, ledger }));
    }
    case 'choice': {
      const c = s.choiceOf;
      if (!c) return advance(s);
      const value = p.choice !== undefined ? c.options[p.choice]
        : p.correction?.to ?? p.bareNumbers[0] ?? p.unsensedDays ?? p[c.field];
      if (value === undefined) return unclear(s);
      const ledger = { ...s.ledger, [c.field]: value };
      return advance(understood({ ...s, ledger, choiceOf: undefined }), corrected(c.field, value));
    }
    case 'confirm': {
      const { ledger, changed } = merge({ ...s, expect: null }, p);
      const real = changed.filter((f) => f !== 'sites');
      if (real.length) {
        const f = real[real.length - 1];
        return advance(understood({ ...s, ledger }), corrected(f, valueOf(ledger, f)));
      }
      if (p.yes) {
        const ok = understood(s);
        if (s.ledger.wageRate !== undefined) return toSummary(ok);
        return say({ ...ok, stage: 'wage', expect: 'wageRate' }, SAY.askWage);
      }
      if (p.no) return say(understood(s), SAY.whatWrong, readback(s.ledger));
      return unclear(s);
    }
    case 'wage': {
      if (p.skip || (p.no && !p.bareNumbers.length)) {
        return toSummary(understood({ ...s, ledger: { ...s.ledger, wageSkipped: true } }));
      }
      const v = p.wageRate ?? p.payment.amount ?? p.bareNumbers[0];
      if (v === undefined || v <= 0) return unclear(s);
      return toSummary(understood({ ...s, ledger: { ...s.ledger, wageRate: v } }));
    }
    case 'summary': {
      const { ledger, changed } = merge({ ...s, expect: null }, p);
      const real = changed.filter((f) => f !== 'sites');
      if (real.length) {
        const f = real[real.length - 1];
        const next = advance(understood({ ...s, ledger }), corrected(f, valueOf(ledger, f)));
        return next;
      }
      return say(understood(s), SAY.summaryDone);
    }
  }
}

/** Convenience for tests and demo scripts: run several utterances in order. */
export function run(lines: string[], year = 2026): ConvState {
  return lines.reduce((st, text) => step(st, { type: 'text', text }), initialState(year));
}

export { pendingDays };
