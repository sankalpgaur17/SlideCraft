import { scriptCase } from '../scripts.js';
import type { ScriptSpec } from '../scripts.js';
import type { Family } from '../types.js';

const HI: ScriptSpec = {
  family: 'devanagari-mixed',
  lang: 'hi-IN',
  fonts: ['Mangal', 'Nirmala UI', 'Arial Unicode MS'],
  titles: ['कार्यकारी सारांश', 'तीसरी तिमाही के नतीजे', 'वर्ष 2027 की योजना', 'हमारी टीम'],
  lines: [
    'राजस्व 18% बढ़कर ₹12,34,567 हो गया',
    'हमने पुणे, जयपुर और लखनऊ में 3 नए कार्यालय खोले',
    'इस तिमाही में 1,240 नए ग्राहक जुड़े',
    'संपर्क करें: sales@example.com',
    'लक्ष्य 30/06/2027 तक लागत में 7% की कमी है',
    'कुल बजट ₹4.5 करोड़ है, जिसमें 5% आकस्मिक निधि शामिल है',
  ],
};

const MR: ScriptSpec = {
  family: 'devanagari-mixed',
  lang: 'mr-IN',
  fonts: ['Mangal', 'Nirmala UI'],
  titles: ['सारांश', 'तिमाही निकाल', 'पुढील योजना'],
  lines: ['महसूल 18% ने वाढून ₹2.5 कोटी झाला', 'नवीन ग्राहक 1,240 आहेत', 'पुढील बैठक 15/09/2026 रोजी आहे'],
};

// Hinglish: Devanagari and Latin words inside the same runs
const HINGLISH: ScriptSpec = {
  ...HI,
  lang: 'hi-IN',
  fonts: ['Calibri', 'Arial'],
  lines: [
    'Q3 में revenue 18% बढ़ा, target ₹5 करोड़ है',
    'Marketing budget ₹25 लाख, ROI 3.2x',
    'Team को 12 नए engineers चाहिए by March 2027',
    'Dashboard link: https://example.com/dash देखें',
  ],
};

export const family: Family = {
  name: 'devanagari-mixed',
  cases: [
    scriptCase(HI, 'hi-plain', { slides: 4, seed: 31 }),
    scriptCase(HI, 'hi-mixed', { slides: 5, seed: 32, mixLatin: true, table: true }),
    scriptCase(HI, 'hi-placeholders', { slides: 4, seed: 33, placeholders: true }),
    scriptCase(MR, 'mr-plain', { slides: 3, seed: 34 }),
    scriptCase(HINGLISH, 'hinglish', { slides: 4, seed: 35, placeholders: true, table: true }),
  ],
};
