// Word lists for understanding spoken Hindi / Hinglish about work days and wages.
// Speech engines return either Latin-script Hinglish ("baarah din") or Devanagari
// ("बारह दिन"), so every Devanagari word is mapped onto one Latin spelling first.

/** Spoken number words (Latin script, common spellings) -> value. */
export const NUMBER_WORDS: Record<string, number> = {
  shunya: 0, zero: 0,
  ek: 1, one: 1,
  do: 2, two: 2,
  teen: 3, tin: 3, three: 3,
  char: 4, chaar: 4, four: 4,
  paanch: 5, panch: 5, five: 5,
  chhe: 6, chhah: 6, chah: 6, che: 6, chhai: 6, six: 6,
  saat: 7, sat: 7, seven: 7,
  aath: 8, ath: 8, eight: 8,
  nau: 9, nine: 9,
  dus: 10, das: 10, ten: 10,
  gyarah: 11, gyara: 11, gyaarah: 11, eleven: 11,
  barah: 12, baarah: 12, bara: 12, baara: 12, twelve: 12,
  terah: 13, tera: 13, thirteen: 13,
  chaudah: 14, chauda: 14, chodah: 14, choudah: 14, fourteen: 14,
  pandrah: 15, pandra: 15, pandarah: 15, fifteen: 15,
  solah: 16, sola: 16, sixteen: 16,
  satrah: 17, satra: 17, seventeen: 17,
  atharah: 18, athara: 18, attharah: 18, eighteen: 18,
  unnis: 19, unees: 19, unnees: 19, nineteen: 19,
  bees: 20, bis: 20, twenty: 20,
  ikkis: 21, ikkees: 21,
  bais: 22, baees: 22, baais: 22,
  teis: 23, teyis: 23,
  chaubis: 24, chaubees: 24,
  pachchis: 25, pachis: 25, pachees: 25, pacchis: 25,
  chhabbis: 26, chabbis: 26,
  sattais: 27, sattaees: 27,
  atthais: 28, athais: 28, atthaees: 28,
  untis: 29, unatis: 29, untees: 29,
  tees: 30, tis: 30, thirty: 30,
  iktis: 31, ikattis: 31, iktees: 31,
  chalis: 40, chaalis: 40, forty: 40,
  pachas: 50, pachaas: 50, fifty: 50,
  sattar: 70, assi: 80, nabbe: 90,
  dhai: 2.5, dedh: 1.5, dhaai: 2.5,
};

/** Multipliers used in amounts, e.g. "do sau pachas" = 250. */
export const MULTIPLIERS: Record<string, number> = {
  sau: 100, hundred: 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000,
};

/** Devanagari word -> Latin token understood by the parser. */
const DEVANAGARI_RAW: Record<string, string> = {
  'शून्य': 'shunya', 'एक': 'ek', 'दो': 'do', 'तीन': 'teen', 'चार': 'char', 'पांच': 'paanch', 'पाँच': 'paanch',
  'छह': 'chhah', 'छः': 'chhah', 'छे': 'chhah', 'सात': 'saat', 'आठ': 'aath', 'नौ': 'nau', 'दस': 'das',
  'ग्यारह': 'gyarah', 'बारह': 'baarah', 'तेरह': 'terah', 'चौदह': 'chaudah', 'पंद्रह': 'pandrah', 'पन्द्रह': 'pandrah',
  'सोलह': 'solah', 'सत्रह': 'satrah', 'अठारह': 'atharah', 'उन्नीस': 'unnis', 'बीस': 'bees', 'इक्कीस': 'ikkis',
  'बाईस': 'bais', 'तेईस': 'teis', 'चौबीस': 'chaubis', 'पच्चीस': 'pachchis', 'छब्बीस': 'chhabbis',
  'सत्ताईस': 'sattais', 'अट्ठाईस': 'atthais', 'उनतीस': 'untis', 'तीस': 'tees', 'इकतीस': 'iktis',
  'चालीस': 'chalis', 'पचास': 'pachas', 'सत्तर': 'sattar', 'अस्सी': 'assi', 'नब्बे': 'nabbe',
  'सौ': 'sau', 'हजार': 'hazaar', 'हज़ार': 'hazaar', 'ढाई': 'dhai', 'डेढ़': 'dedh',
  'दिन': 'din', 'काम': 'kaam', 'किया': 'kiya', 'किए': 'kiye', 'किये': 'kiye', 'करा': 'kara',
  'पैसा': 'paisa', 'पैसे': 'paise', 'मिला': 'mila', 'मिले': 'mile', 'मिली': 'mili', 'आया': 'aaya', 'आए': 'aaye', 'आये': 'aaye',
  'भुगतान': 'bhugtan', 'पेमेंट': 'payment', 'तारीख': 'tarikh', 'तारीख़': 'tarikh', 'तारिख': 'tarikh',
  'को': 'ko', 'में': 'mein', 'मे': 'mein', 'नहीं': 'nahi', 'नही': 'nahi', 'ना': 'na', 'न': 'na',
  'हाँ': 'haan', 'हां': 'haan', 'हा': 'haan', 'जी': 'ji', 'सही': 'sahi', 'ठीक': 'theek', 'गलत': 'galat', 'ग़लत': 'galat',
  'था': 'tha', 'थे': 'the', 'थी': 'thi', 'है': 'hai', 'हैं': 'hain',
  'हफ्ते': 'hafte', 'हफ़्ते': 'hafte', 'हफ्ता': 'hafta', 'हफ़्ता': 'hafta', 'सप्ताह': 'hafta',
  'से': 'se', 'तक': 'tak', 'खत्म': 'khatam', 'ख़त्म': 'khatam', 'समाप्त': 'khatam',
  'रुपये': 'rupaye', 'रुपए': 'rupaye', 'रुपया': 'rupaye', 'रूपये': 'rupaye', 'रु': 'rs',
  'मजदूरी': 'mazdoori', 'मज़दूरी': 'mazdoori', 'दिहाड़ी': 'dihadi', 'रोज': 'roz', 'रोज़': 'roz',
  'सिर्फ': 'sirf', 'सिर्फ़': 'sirf', 'केवल': 'sirf', 'का': 'ka', 'की': 'ki', 'के': 'ke', 'बाकी': 'baaki', 'बाक़ी': 'baaki',
  'पता': 'pata', 'मालूम': 'maloom', 'शिकायत': 'shikayat', 'बैंक': 'bank', 'बैलेंस': 'balance', 'खाता': 'khata',
  'तालाब': 'talab', 'सड़क': 'sadak', 'सडक': 'sadak', 'रोड': 'road', 'पॉन्ड': 'pond', 'नहर': 'nahar', 'कुआं': 'kuan',
  'कुआँ': 'kuan', 'नाला': 'nala', 'मेड़': 'medh', 'पेड़': 'ped', 'दोबारा': 'dobara', 'फिर': 'phir', 'शुरू': 'shuru',
  'पहला': 'pehla', 'दूसरा': 'doosra', 'कहा': 'kaha', 'साइट': 'site', 'पर': 'par', 'पे': 'pe', 'और': 'aur',
  'जनवरी': 'january', 'फरवरी': 'february', 'फ़रवरी': 'february', 'मार्च': 'march', 'अप्रैल': 'april', 'मई': 'may',
  'जून': 'june', 'जुलाई': 'july', 'अगस्त': 'august', 'सितंबर': 'september', 'सितम्बर': 'september',
  'अक्टूबर': 'october', 'अक्तूबर': 'october', 'नवंबर': 'november', 'नवम्बर': 'november',
  'दिसंबर': 'december', 'दिसम्बर': 'december',
};

/** Strip nukta and fold chandrabindu so spelling variants match one key. */
export function foldDevanagari(s: string): string {
  return s.normalize('NFC').replace(/\u093C/g, '').replace(/\u0901/g, '\u0902');
}

export const DEVANAGARI: Record<string, string> = Object.fromEntries(
  Object.entries(DEVANAGARI_RAW).map(([k, v]) => [foldDevanagari(k), v]),
);

/** Month spellings (English and common Hinglish) -> month number 1-12. "mai" is skipped: it usually means "I". */
export const MONTHS: Record<string, number> = {
  january: 1, jan: 1, janvari: 1, janwari: 1,
  february: 2, feb: 2, farvari: 2, farwari: 2,
  march: 3, maarch: 3,
  april: 4, aprail: 4, apr: 4,
  may: 5,
  june: 6, jun: 6, joon: 6,
  july: 7, jul: 7, julai: 7,
  august: 8, aug: 8, agast: 8, agust: 8,
  september: 9, sept: 9, sep: 9, sitambar: 9, sitamber: 9,
  october: 10, oct: 10, aktubar: 10, oktober: 10, aktoobar: 10,
  november: 11, nov: 11, navambar: 11, navamber: 11,
  december: 12, dec: 12, disambar: 12, disamber: 12,
};

export const MONTH_NAMES = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
export const MONTH_NAMES_DEV = ['', 'जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई',
  'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];

const set = (words: string) => new Set(words.split(' '));

export const KW = {
  day: set('din dino dinon day days divas dihadi'),
  work: set('kaam work worked kiya kiye kari kara kia mazdoor'),
  pay: set('paisa paise paysa payment paid pay mila mile mili aaya aaye aya aye bhugtan credit khate account'),
  date: set('tarikh tareekh tarik date'),
  money: set('rs rupaye rupay rupees rupee rupiya rupaiya inr'),
  wage: set('mazdoori majdoori majduri mazduri wage wages roz rozana rate dihadi'),
  end: set('tak khatam khtm band closed end ended'),
  week: set('hafta hafte hafton week weeks saptah'),
  yes: set('haan han haa ha hanji ji sahi theek thik yes ok okay correct bilkul right'),
  no: set('nahi nahin nai na galat no wrong'),
  outOfScope: set('shikayat complaint fir balance case darj police loan'),
  restart: set('restart'),
  first: set('pehla pahla first'),
  second: set('doosra dusra second'),
};

/** Worksite words -> label shown on the ledger. */
export const SITES: Record<string, string> = {
  pond: 'Talab (pond)', talab: 'Talab (pond)', talaab: 'Talab (pond)',
  road: 'Sadak (road)', sadak: 'Sadak (road)', sarak: 'Sadak (road)',
  canal: 'Nahar (canal)', nahar: 'Nahar (canal)', nehar: 'Nahar (canal)',
  well: 'Kuan (well)', kuan: 'Kuan (well)', kua: 'Kuan (well)',
  nala: 'Nala (drain)', drain: 'Nala (drain)',
  ped: 'Ped lagana (plantation)', plantation: 'Ped lagana (plantation)',
  medh: 'Medh (field bund)', bund: 'Medh (field bund)',
};

/** Pairs that speech engines (and people) often confuse: baarah/bees, do/dus, ... */
export const CONFUSABLE: Record<number, number> = {
  12: 20, 20: 12, 2: 10, 10: 2, 13: 30, 30: 13, 14: 40, 40: 14, 15: 50, 50: 15,
};
