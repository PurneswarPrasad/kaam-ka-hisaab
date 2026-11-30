import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUtterance, tokenise } from '../src/logic/parser';

test('reads the main example sentence', () => {
  const p = parseUtterance('October mein 12 din kaam kiya, pond pe aur road pe, paisa sirf 8 din ka aaya, 20 tarikh ko.');
  assert.equal(p.month, 10);
  assert.equal(p.daysWorked, 12);
  assert.equal(p.daysPaid, 8);
  assert.equal(p.payment.day, 20);
  assert.deepEqual(p.sites, ['Talab (pond)', 'Sadak (road)']);
});

test('understands Hindi number words', () => {
  const cases: [string, number][] = [['baarah', 12], ['bees', 20], ['aath', 8], ['do', 2], ['dus', 10], ['chaudah', 14], ['pandrah', 15]];
  for (const [w, n] of cases) assert.equal(parseUtterance(`${w} din kaam kiya`).daysWorked, n, w);
});

test('understands Devanagari speech output', () => {
  const p = parseUtterance('अक्टूबर में बारह दिन काम किया, पैसा सिर्फ़ आठ दिन का आया, २० तारीख को');
  assert.equal(p.month, 10);
  assert.equal(p.daysWorked, 12);
  assert.equal(p.daysPaid, 8);
  assert.equal(p.payment.day, 20);
});

test('handles Hinglish month spellings and English words', () => {
  assert.equal(parseUtterance('agast mein kaam').month, 8);
  assert.equal(parseUtterance('navambar').month, 11);
  assert.equal(parseUtterance('payment 6 days ka aaya').daysPaid, 6);
});

test('folds compound amounts', () => {
  assert.deepEqual(tokenise('do sau pachas'), [{ kind: 'num', n: 250 }]);
  assert.equal(parseUtterance('mazdoori do sau assi rupaye').wageRate, 280);
  assert.equal(parseUtterance('ek din ki mazdoori 250 rupaye hai').wageRate, 250);
  assert.equal(parseUtterance('ek din ki mazdoori 250 rupaye hai').daysWorked, undefined);
});

test('separates work end date from payment date', () => {
  const a = parseUtterance('September mein 1 se 14 tarikh tak 12 din kaam kiya');
  assert.equal(a.workEndDay, 14);
  assert.equal(a.daysWorked, 12);
  assert.equal(a.payment.day, undefined);
  const b = parseUtterance('paisa 10 din ka 20 October ko aaya');
  assert.equal(b.daysPaid, 10);
  assert.deepEqual(b.payment, { day: 20, month: 10 });
  assert.equal(b.month, undefined, 'payment month is not the work month');
});

test('detects corrections, yes, no, skip and out of scope', () => {
  assert.deepEqual(parseUtterance('nahi, 12 nahi, 14 tha').correction, { from: 12, to: 14 });
  assert.equal(parseUtterance('haan sahi hai').yes, true);
  assert.equal(parseUtterance('sahi nahi hai').yes, false);
  assert.equal(parseUtterance('galat hai').no, true);
  assert.equal(parseUtterance('pata nahi').skip, true);
  assert.equal(parseUtterance('pata nahi').no, false);
  assert.equal(parseUtterance('meri shikayat darj karo').outOfScope, true);
  assert.equal(parseUtterance('bank balance check karo').outOfScope, true);
});

test('weeks become six working days each', () => {
  assert.equal(parseUtterance('do hafte ka tha').weeksAsDays, 12);
  assert.equal(parseUtterance('ek hafte ka').weeksAsDays, 6);
});

test('noise and empty input are flagged as empty', () => {
  assert.equal(parseUtterance('').empty, true);
  assert.equal(parseUtterance('hmm aaa').empty, true);
});
