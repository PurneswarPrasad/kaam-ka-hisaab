import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, run, step } from '../src/logic/conversation';
import { lateCheck, formatRupees } from '../src/logic/ledger';
import { buildNote, noteAsText } from '../src/logic/messages';
import { llmToUtterance } from '../src/logic/fromLlm';
import { DEMO_WORKERS } from '../src/demo/workers';
import { needsAiHelp } from '../src/logic/aiAssist';
import { parseUtterance } from '../src/logic/parser';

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

test('LLM flat schema, weeks and amount/wage are handled', () => {
  const t = llmToUtterance({ month: 10, days_worked: 12, days_paid: 6, worksites: ['talab khodna'] });
  const s = run([t]);
  assert.equal(s.ledger.daysWorked, 12);
  assert.equal(s.ledger.daysPaid, 6);
  const u = llmToUtterance({ month: 11, days_worked: 12, pay_amount: 1500, wage_rate: 250 });
  const s2 = run([u]);
  assert.equal(s2.ledger.daysPaid, 6, 'derived from 1500 / 250');
  assert.equal(s2.ledger.wageRate, 250);
  const v = llmToUtterance({ month: 9, days_worked: 10, days_paid: 10, pay_day: 20, pay_month: 10, work_end_day: 14 });
  const s3 = run([v]);
  assert.equal(s3.ledger.workEndDay, 14);
  assert.deepEqual(s3.ledger.payment, { day: 20, month: 10 });
});

test('AI help is only asked for when the rules miss day counts in a long answer', () => {
  const ask = (t: string) => needsAiHelp(t, parseUtterance(t));
  assert.equal(ask('Diwali se pehle wale mahine mein, matlab October, do hafte talab khodne gaya tha, ek hafte ka hi paisa aaya'), true);
  assert.equal(ask('October mein 12 din kaam kiya, paisa sirf 8 din ka aaya'), false);
  assert.equal(ask('haan'), false);
  assert.equal(ask('ek hafte ka'), false);
  assert.equal(ask('nahi, 20 nahi, 12 tha'), false);
  for (const w of DEMO_WORKERS) for (const line of w.lines) assert.equal(ask(line), false, `demo stays rule-based: ${line}`);
});

test('Sarvam STT Devanagari / codemix output is understood', () => {
  const s = run(['October में 12 दिन काम किया, तालाब पे और सड़क पे, पैसा सिर्फ़ 8 दिन का आया, 20 तारीख़ को।']);
  assert.equal(s.stage, 'confirm');
  assert.equal(s.ledger.daysWorked, 12);
  assert.equal(s.ledger.daysPaid, 8);
  assert.deepEqual(s.ledger.sites, ['Talab (pond)', 'Sadak (road)']);
  const t = run(['मोहन जी, सितंबर में 14 तारीख तक 12 दिन काम किया और पैसा 20 अक्टूबर को आया।']);
  assert.equal(t.ledger.workEndDay, 14);
  assert.deepEqual(t.ledger.payment, { day: 20, month: 10 });
});
