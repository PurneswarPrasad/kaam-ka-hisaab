// Everything the app says. Each line has the Hinglish text shown on screen (hi),
// a Devanagari version for the Hindi voice (dev) and an English subtitle (en).
import { MONTH_NAMES, MONTH_NAMES_DEV } from './lexicon';
import { LateCheck, Ledger, formatRupees, lateCheck, pendingAmount, pendingDays } from './ledger';

export interface Say { hi: string; dev: string; en: string }

const m = (n?: number) => (n ? MONTH_NAMES[n] : '');
const md = (n?: number) => (n ? MONTH_NAMES_DEV[n] : '');
const join = (...parts: Say[]): Say => ({
  hi: parts.map((p) => p.hi).join(' '),
  dev: parts.map((p) => p.dev).join(' '),
  en: parts.map((p) => p.en).join(' '),
});
export const combine = join;

export const SAY = {
  greet: {
    hi: 'Bataiye, aapne kitne din kaam kiya aur kitne din ka paisa mila?',
    dev: 'बताइए, आपने कितने दिन काम किया और कितने दिन का पैसा मिला?',
    en: "Tell me how many days you worked and how many days you've been paid for.",
  },
  unclear: {
    hi: 'Aawaz saaf nahi aayi, dobara boliye.',
    dev: 'आवाज़ साफ़ नहीं आई, दोबारा बोलिए।',
    en: "I couldn't hear that clearly, please say it again.",
  },
  unclearPad: {
    hi: 'Aawaz saaf nahi aayi. Neeche number dabaiye.',
    dev: 'आवाज़ साफ़ नहीं आई। नीचे नंबर दबाइए।',
    en: 'Still unclear. Tap the number below instead.',
  },
  askMonth: { hi: 'Yeh kaunse mahine ki baat hai?', dev: 'यह कौन से महीने की बात है?', en: 'Which month is this about?' },
  askWorked: { hi: 'Kitne din kaam kiya?', dev: 'कितने दिन काम किया?', en: 'How many days did you work?' },
  askPaid: { hi: 'Kitne din ka paisa mila?', dev: 'कितने दिन का पैसा मिला?', en: 'How many days have you been paid for?' },
  askWorkEnd: {
    hi: 'Kaam kis tarikh ko khatam hua tha?',
    dev: 'काम किस तारीख को खत्म हुआ था?',
    en: 'On what date did the work end?',
  },
  paidMoreThanWorked: {
    hi: 'Paise ke din kaam ke din se zyada nahi ho sakte. Kitne din kaam kiya?',
    dev: 'पैसे के दिन काम के दिन से ज़्यादा नहीं हो सकते। कितने दिन काम किया?',
    en: "Paid days can't be more than worked days. How many days did you work?",
  },
  whatWrong: {
    hi: "Kya galat hai? Sahi number boliye, jaise 'nahi, 12 nahi, 14 tha'.",
    dev: 'क्या गलत है? सही नंबर बोलिए, जैसे नहीं, बारह नहीं, चौदह था।',
    en: "What's wrong? Say the right number, like 'no, not 12, it was 14'.",
  },
  askWage: {
    hi: "Ek din ki mazdoori kitni hai? Pata nahi to 'pata nahi' boliye.",
    dev: 'एक दिन की मज़दूरी कितनी है? पता नहीं तो पता नहीं बोलिए।',
    en: "How much is one day's wage? Say 'pata nahi' to skip.",
  },
  late: {
    hi: 'Yeh paisa der se aaya. Aapko der ka muavza mil sakta hai.',
    dev: 'यह पैसा देर से आया। आपको देर का मुआवज़ा मिल सकता है।',
    en: 'This payment was late. You may be owed compensation.',
  },
  outOfScope: {
    hi: 'Yeh app sirf aapka hisaab aur note banata hai. Shikayat darj karna ya bank dekhna yeh nahi karta.',
    dev: 'यह ऐप सिर्फ आपका हिसाब और नोट बनाता है। शिकायत दर्ज करना या बैंक देखना यह नहीं करता।',
    en: "This app only works out your account and prepares a note. It can't file complaints or check a bank.",
  },
  restart: { hi: 'Theek hai, naya hisaab shuru karte hain.', dev: 'ठीक है, नया हिसाब शुरू करते हैं।', en: "OK, let's start a new account." },
  summaryDone: {
    hi: "Note neeche hai. Ise panchayat ya helpdesk par dikhaiye ya sunaiye.",
    dev: 'नोट नीचे है। इसे पंचायत या हेल्पडेस्क पर दिखाइए या सुनाइए।',
    en: 'Your note is below. Show it or play it at the panchayat or a helpdesk.',
  },
} satisfies Record<string, Say>;

export const askWeek = (day: number): Say => ({
  hi: `${day} tarikh wala paisa ek hafte ka tha ya do hafte ka?`,
  dev: `${day} तारीख वाला पैसा एक हफ्ते का था या दो हफ्ते का?`,
  en: `Was the payment on the ${day}th for one week or two?`,
});

export const choice = (a: number, b: number): Say => ({
  hi: `Aapne ${a} kaha ya ${b}?`,
  dev: `आपने ${a} कहा या ${b}?`,
  en: `Did you say ${a} or ${b}?`,
});

export const FIELD_LABEL: Record<string, Say> = {
  daysWorked: { hi: 'kaam ke din', dev: 'काम के दिन', en: 'days worked' },
  daysPaid: { hi: 'paise ke din', dev: 'पैसे के दिन', en: 'days paid' },
  wageRate: { hi: 'mazdoori', dev: 'मज़दूरी', en: 'daily wage' },
  workEndDay: { hi: 'kaam khatam hone ki tarikh', dev: 'काम खत्म होने की तारीख', en: 'work end date' },
  payDay: { hi: 'paise ki tarikh', dev: 'पैसे की तारीख', en: 'payment date' },
  month: { hi: 'mahina', dev: 'महीना', en: 'month' },
};

export const corrected = (field: string, value: string | number): Say => {
  const l = FIELD_LABEL[field];
  return { hi: `Theek hai, ${l.hi} ${value} kar diya.`, dev: `ठीक है, ${l.dev} ${value} कर दिया।`, en: `OK, ${l.en} changed to ${value}.` };
};

export function readback(l: Ledger): Say {
  const p = pendingDays(l) ?? 0;
  const tail: Say = p > 0
    ? { hi: `${p} din baaki hai.`, dev: `${p} दिन बाकी है।`, en: `so ${p} days are pending.` }
    : { hi: 'koi din baaki nahi hai.', dev: 'कोई दिन बाकी नहीं है।', en: 'so nothing is pending.' };
  return {
    hi: `Aapne ${m(l.month)} mein ${l.daysWorked} din kaam kiya, ${l.daysPaid} din ka paisa mila, ${tail.hi} Sahi hai?`,
    dev: `आपने ${md(l.month)} में ${l.daysWorked} दिन काम किया, ${l.daysPaid} दिन का पैसा मिला, ${tail.dev} सही है?`,
    en: `You worked ${l.daysWorked} days in ${m(l.month)} and were paid for ${l.daysPaid}, ${tail.en} Is that right?`,
  };
}

export function lateLine(c: LateCheck): Say {
  const date = `${c.paidOn.day} ${m(c.paidOn.month)}`;
  const dateDev = `${c.paidOn.day} ${md(c.paidOn.month)}`;
  const amt = c.compensationAmount !== undefined ? formatRupees(c.compensationAmount) : undefined;
  return {
    hi: `${date} ka paisa kaam khatam hone ke ${c.delayDays} din baad aaya (seema 15 din).`
      + (amt ? ` Der ka muavza lagbhag ${amt} ho sakta hai.` : ` Muavza: der ke har din ka 0.05%.`),
    dev: `${dateDev} का पैसा काम खत्म होने के ${c.delayDays} दिन बाद आया, सीमा पंद्रह दिन है।`
      + (amt ? ` देर का मुआवज़ा लगभग ${amt} हो सकता है।` : ' मुआवज़ा देर के हर दिन का 0.05 प्रतिशत है।'),
    en: `The payment on ${date} came ${c.delayDays} days after work ended (limit: 15 days).`
      + (amt ? ` Delay compensation could be about ${amt}.` : ' Compensation is 0.05% of the wage per day of delay.'),
  };
}

export interface Note {
  lines: Say[];
  questions: Say[];
  late?: LateCheck;
  pendingAmount?: number;
}

/** The note the worker takes to the panchayat. Amounts are always approximate. */
export function buildNote(l: Ledger): Note {
  const p = pendingDays(l) ?? 0;
  const amt = pendingAmount(l);
  const late = lateCheck(l);
  const lines: Say[] = [
    { hi: `Mahina: ${m(l.month)}`, dev: `महीना: ${md(l.month)}`, en: `Month: ${m(l.month)}` },
    { hi: `Kaam kiya: ${l.daysWorked} din`, dev: `काम किया: ${l.daysWorked} दिन`, en: `Days worked: ${l.daysWorked}` },
    { hi: `Paisa mila: ${l.daysPaid} din`, dev: `पैसा मिला: ${l.daysPaid} दिन`, en: `Days paid: ${l.daysPaid}` },
    {
      hi: `Baaki: ${p} din${amt !== undefined ? ` (lagbhag ${formatRupees(amt)})` : ''}`,
      dev: `बाकी: ${p} दिन${amt !== undefined ? `, लगभग ${formatRupees(amt)}` : ''}`,
      en: `Pending: ${p} days${amt !== undefined ? ` (approx. ${formatRupees(amt)})` : ''}`,
    },
  ];
  if (l.sites.length) {
    lines.push({ hi: `Kaam ki jagah: ${l.sites.join(', ')}`, dev: `काम की जगह: ${l.sites.join(', ')}`, en: `Worksites: ${l.sites.join(', ')}` });
  }
  if (late?.late) lines.push(lateLine(late));
  const questions: Say[] = [];
  if (p > 0) {
    questions.push({
      hi: `Mere ${m(l.month)} ke ${p} din ka paisa abhi tak kyun nahi aaya? Muster roll mein mere kitne din darj hain?`,
      dev: `मेरे ${md(l.month)} के ${p} दिन का पैसा अभी तक क्यों नहीं आया? मस्टर रोल में मेरे कितने दिन दर्ज हैं?`,
      en: `Why haven't I been paid for ${p} days of ${m(l.month)}? How many days does the muster roll show for me?`,
    });
  }
  if (late?.late) {
    questions.push({
      hi: 'Mera paisa 15 din se zyada der se aaya. Der ka muavza mere khate mein kab aayega?',
      dev: 'मेरा पैसा पंद्रह दिन से ज़्यादा देर से आया। देर का मुआवज़ा मेरे खाते में कब आएगा?',
      en: 'My wages came more than 15 days late. When will the delay compensation reach my account?',
    });
  }
  if (questions.length < 2) {
    questions.push({
      hi: 'Mera agla bhugtan kab tak aayega, aur main use kaise check karun?',
      dev: 'मेरा अगला भुगतान कब तक आएगा, और मैं उसे कैसे चेक करूं?',
      en: 'When will my next payment come, and how can I check it?',
    });
  }
  return { lines, questions: questions.slice(0, 2), late, pendingAmount: amt };
}

export function noteAsText(l: Ledger): string {
  const n = buildNote(l);
  return [
    'KAAM KA HISAAB - note (approximate, from what I told the app)',
    ...n.lines.map((s) => `• ${s.hi}\n  ${s.en}`),
    'Panchayat se poochhein / Ask at the panchayat:',
    ...n.questions.map((q, i) => `${i + 1}. ${q.hi}\n   ${q.en}`),
    'This note is not an official record. Please bring your job card or passbook.',
  ].join('\n');
}

export function noteAsSpeech(l: Ledger): string {
  const n = buildNote(l);
  return [...n.lines.map((s) => s.dev), 'पंचायत से पूछिए:', ...n.questions.map((q) => q.dev)].join(' ');
}

export function summaryIntro(l: Ledger): Say {
  const late = lateCheck(l);
  const parts: Say[] = [];
  if (late?.late) parts.push(SAY.late, lateLine(late));
  const p = pendingDays(l) ?? 0;
  const amt = pendingAmount(l);
  parts.push(p > 0
    ? {
      hi: `${p} din ka paisa baaki hai${amt !== undefined ? `, lagbhag ${formatRupees(amt)}` : ''}.`,
      dev: `${p} दिन का पैसा बाकी है${amt !== undefined ? `, लगभग ${formatRupees(amt)}` : ''}।`,
      en: `${p} days are unpaid${amt !== undefined ? `, about ${formatRupees(amt)}` : ''}.`,
    }
    : { hi: 'Sab din ka paisa mil gaya hai.', dev: 'सब दिन का पैसा मिल गया है।', en: 'All days have been paid.' });
  parts.push(SAY.summaryDone);
  return join(...parts);
}
