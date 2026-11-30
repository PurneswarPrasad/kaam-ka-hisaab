// Three fictional workers so judges can try the full flow without a mic or keys.
// Each line is what the worker "says"; an empty line simulates background noise.
export interface DemoWorker {
  id: string;
  name: string;
  village: string;
  icon: string;
  story: string;
  lines: string[];
}

export const DEMO_WORKERS: DemoWorker[] = [
  {
    id: 'ramesh',
    name: 'Ramesh',
    village: 'Fictional · Barabanki, UP',
    icon: '👨🏽‍🌾',
    story: 'Simple case: 12 days worked, paid for 8.',
    lines: [
      'October mein 12 din kaam kiya, pond pe aur road pe, paisa sirf 8 din ka aaya, 20 tarikh ko.',
      'Haan',
      'Mazdoori 250 rupaye roz',
    ],
  },
  {
    id: 'sunita',
    name: 'Sunita',
    village: 'Fictional · Tonk, Rajasthan',
    icon: '👩🏽‍🌾',
    story: 'Noise, then "baarah" misheard as "bees", fixed by voice.',
    lines: [
      '',
      'Agast mein bees din kaam kiya nahar pe, das din ka paisa mila 25 tarikh ko',
      'Nahi, 20 nahi, 12 tha',
      'Haan, sahi hai',
      'Pata nahi',
    ],
  },
  {
    id: 'mohan',
    name: 'Mohan',
    village: 'Fictional · Sehore, MP',
    icon: '🧑🏽‍🌾',
    story: 'Late payment: paid 36 days after work ended.',
    lines: [
      'September mein 1 se 14 tarikh tak 12 din kaam kiya talab pe',
      'Paisa 10 din ka 20 October ko aaya',
      'Haan',
      'Ek din ki mazdoori 280 rupaye hai',
    ],
  },
];
