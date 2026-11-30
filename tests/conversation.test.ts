import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, run, step } from '../src/logic/conversation';
import { lateCheck, formatRupees } from '../src/logic/ledger';
import { buildNote, noteAsText } from '../src/logic/messages';
import { llmToUtterance } from '../src/logic/fromLlm';
import { DEMO_WORKERS } from '../src/demo/workers';

test('greets with the main question', () => {
  assert.equal(initialState().reply.hi, 'Bataiye, aapne kitne din kaam kiya aur kitne din ka paisa mila?');
});

test('reads back and confirms', () => {
  const s = run(['October mein 12 din kaam kiya, pond pe aur road pe, paisa sirf 8 din ka aaya, 20 tarikh ko.']);
  assert.equal(s.stage, 'confirm');
  assert.equal(s.reply.hi, 'Aapne October mein 12 din kaam kiya, 8 din ka paisa mila, 4 din baaki hai. Sahi hai?');
});

test('a correction changes only that field', () => {
  const s = run(['Agast mein bees din kaam kiya, das din ka paisa mila 25 tarikh ko', 'nahi, 20 nahi, 12 tha']);
  assert.equal(s.ledger.daysWorked, 12);
  assert.equal(s.ledger.daysPaid, 10);
  assert.equal(s.ledger.payment.day, 25);
  assert.equal(s.ledger.month, 8);
  assert.match(s.reply.hi, /^Theek hai, kaam ke din 12 kar diya\./);
});

test('paid more than worked asks the baarah/bees question', () => {
  const s = run(['October mein 12 din kaam kiya, 20 din ka paisa mila']);
  assert.equal(s.stage, 'choice');
  assert.equal(s.reply.hi, 'Aapne 20 kaha ya 12?');
  const t = step(s, { type: 'text', text: '12' });
  assert.equal(t.ledger.daysPaid, 12);
  assert.equal(t.stage, 'confirm');
});

test('missing month is asked for', () => {
  const s = run(['12 din kaam kiya aur 8 din ka paisa mila']);
  assert.equal(s.reply.hi, 'Yeh kaunse mahine ki baat hai?');
  assert.equal(step(s, { type: 'text', text: 'november' }).stage, 'confirm');
});

test('answer "8 din" to the paid question goes to days paid', () => {
  const s = run(['October mein 12 din kaam kiya', '8 din']);
  assert.equal(s.ledger.daysWorked, 12);
  assert.equal(s.ledger.daysPaid, 8);
});

test('week follow-up: payment date but no paid days', () => {
  const s = run(['October mein 12 din kaam kiya, paisa 20 tarikh ko aaya']);
  assert.equal(s.reply.hi, '20 tarikh wala paisa ek hafte ka tha ya do hafte ka?');
  const t = step(s, { type: 'text', text: 'ek hafte ka' });
  assert.equal(t.ledger.daysPaid, 6);
  assert.equal(t.followUps, 1);
});

test('at most two follow-up questions', () => {
  const s = run(['October mein 12 din kaam kiya, paisa 5 November ko aaya', 'pata nahi', 'pata nahi']);
  assert.ok(s.followUps <= 2);
});

test('two unclear answers show the number pad for that field', () => {
  const s = run(['', '']);
  assert.equal(s.showPad, true);
  assert.equal(s.expect, 'daysWorked');
  const t = step(s, { type: 'pad', value: 14 });
  assert.equal(t.ledger.daysWorked, 14);
  assert.equal(t.showPad, false);
});

test('first unclear answer asks to speak again', () => {
  assert.equal(run(['']).reply.hi, 'Aawaz saaf nahi aayi, dobara boliye.');
});

test('out of scope requests are explained and the question repeated', () => {
  const s = run(['meri shikayat file karo']);
  assert.match(s.reply.hi, /sirf aapka hisaab aur note banata hai/);
  assert.match(s.reply.hi, /Bataiye/);
  assert.equal(s.stage, 'collect');
});

test('late payment and compensation estimate', () => {
  const s = run(DEMO_WORKERS.find((w) => w.id === 'mohan')!.lines);
  assert.equal(s.stage, 'summary');
  const late = lateCheck(s.ledger)!;
  assert.equal(late.delayDays, 36);
  assert.equal(late.late, true);
  assert.equal(late.compensationDays, 20);
  assert.equal(late.compensationAmount, 28); // 10 days x 280 x 0.05% x 20 days
  assert.match(s.reply.hi, /Yeh paisa der se aaya\. Aapko der ka muavza mil sakta hai\./);
  assert.equal(buildNote(s.ledger).questions.length, 2);
});

test('on-time payment is not flagged', () => {
  const s = run(['September mein 14 tarikh tak 12 din kaam kiya', 'paisa 12 din ka 25 September ko aaya', 'haan', 'pata nahi']);
  assert.equal(lateCheck(s.ledger)?.late, false);
  assert.doesNotMatch(s.reply.hi, /der se/);
});

test('all three demo workers finish with a note', () => {
  for (const w of DEMO_WORKERS) {
    const s = run(w.lines);
    assert.equal(s.stage, 'summary', w.id);
    assert.match(noteAsText(s.ledger), /not an official record/);
  }
});

test('restart clears the ledger', () => {
  const s = step(run(['October mein 12 din kaam kiya']), { type: 'text', text: 'dobara shuru karo' });
  assert.equal(s.ledger.daysWorked, undefined);
  assert.equal(s.stage, 'collect');
});

test('rupee formatting uses Indian grouping', () => {
  assert.equal(formatRupees(1000), '₹1,000');
  assert.equal(formatRupees(9712000), '₹97,12,000');
  assert.equal(formatRupees(33.6), '₹33.60');
});

test('LLM extraction is turned back into a sentence the rules can read', () => {
  const text = llmToUtterance({ month: 10, days_worked: 12, days_paid: 8, payments: [{ date_day: 20, date_month: null }] });
  const s = run([text]);
  assert.equal(s.ledger.daysWorked, 12);
  assert.equal(s.ledger.daysPaid, 8);
  assert.equal(s.ledger.payment.day, 20);
});
