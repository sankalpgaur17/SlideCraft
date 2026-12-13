// Scripts mixed per slide, per paragraph and per run: English with Hindi, Arabic, Hebrew, Japanese,
// Chinese, Korean, Thai, Tamil and Bengali; correct, wrong and missing lang attributes; Indian digit
// grouping, Arabic-Indic and Devanagari digits, INR/USD/EUR/JPY amounts.
import { caseMaker } from '../support/content.js';
import { blank, emu, esc } from '../support/pkg.js';
import { sp, txBody } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('language-mix');

interface Lang {
  lang: string;
  script: 'latin' | 'ea' | 'cs';
  font: string;
  text: string;
  rtl?: boolean;
}

const LANGS: Lang[] = [
  {
    lang: 'hi-IN',
    script: 'cs',
    font: 'Mangal',
    text: 'राजस्व में 18% की वृद्धि हुई और बजट ₹12,34,567 है।',
  },
  {
    lang: 'ar-SA',
    script: 'cs',
    font: 'Arial',
    text: 'ارتفعت الإيرادات بنسبة 18% لتصل إلى 4.2 مليون دولار.',
    rtl: true,
  },
  {
    lang: 'he-IL',
    script: 'cs',
    font: 'Arial',
    text: 'ההכנסות עלו ב-18% והגיעו ל-4.2 מיליון דולר.',
    rtl: true,
  },
  {
    lang: 'ja-JP',
    script: 'ea',
    font: 'Yu Gothic',
    text: '売上は前年比18%増の42億円となりました。',
  },
  {
    lang: 'zh-CN',
    script: 'ea',
    font: 'Microsoft YaHei',
    text: '收入同比增长18%，达到420万美元。',
  },
  {
    lang: 'ko-KR',
    script: 'ea',
    font: 'Malgun Gothic',
    text: '매출이 전년 대비 18% 증가한 420만 달러를 기록했습니다.',
  },
  { lang: 'th-TH', script: 'cs', font: 'Leelawadee UI', text: 'รายได้เพิ่มขึ้น 18% เป็น 4.2 ล้านดอลลาร์' },
  {
    lang: 'ta-IN',
    script: 'cs',
    font: 'Nirmala UI',
    text: 'வருவாய் 18% உயர்ந்து ₹4.2 கோடியை எட்டியது.',
  },
  { lang: 'bn-IN', script: 'cs', font: 'Nirmala UI', text: 'রাজস্ব ১৮% বেড়ে ₹৪.২ কোটি হয়েছে।' },
];
const EN: Lang = {
  lang: 'en-US',
  script: 'latin',
  font: 'Calibri',
  text: 'Revenue grew 18% to $4.2M.',
};

/** A run with the language's font on the right script slot; `langAttr` overrides (null = omit). */
const run = (l: Lang, text = l.text, langAttr: string | null = l.lang, sz = 1800): string => {
  const font =
    l.script === 'latin'
      ? `<a:latin typeface="${l.font}"/>`
      : l.script === 'ea'
        ? `<a:ea typeface="${l.font}"/>`
        : `<a:cs typeface="${l.font}"/>`;
  return `<a:r><a:rPr${langAttr === null ? '' : ` lang="${langAttr}"`} sz="${sz}" dirty="0">${font}</a:rPr><a:t>${esc(text)}</a:t></a:r>`;
};
const para = (runs: string, rtl = false): string =>
  `<a:p>${rtl ? '<a:pPr algn="r" rtl="1"/>' : ''}${runs}</a:p>`;
const box = (id: number, y: number, h: number, paras: string): string =>
  sp(
    id,
    { x: emu(0.4), y: emu(y), cx: emu(9.2), cy: emu(h) },
    { txBox: true, text: txBody(paras) },
  );

async function deck(slides: string[]): Promise<Uint8Array> {
  const pkg = await blank(slides.length);
  pkg.slides().forEach((s, i) => pkg.appendShapes(s, slides[i]!));
  return pkg.bytes();
}

/** One slide per language: English title + the language's paragraph, correct lang attributes. */
const perSlide = (): Promise<Uint8Array> =>
  deck(
    LANGS.map(
      (l) =>
        box(2, 0.3, 0.8, para(run(EN, `Results (${l.lang})`, 'en-US', 2800))) +
        box(3, 1.3, 1.5, para(run(l), l.rtl)) +
        box(4, 3, 1, para(run(EN))),
    ),
  );

/** Every language in one paragraph, one run each (correct langs). */
const sameParagraph = (): Promise<Uint8Array> =>
  deck([
    box(2, 0.3, 5, para([EN, ...LANGS].map((l) => run(l, `${l.text} `, l.lang, 1400)).join(''))),
  ]);

/** Same paragraph mix, but all runs say en-US (wrong) on slide 1 and carry no lang at all on slide 2. */
const wrongLang = (): Promise<Uint8Array> =>
  deck([
    box(2, 0.3, 5, LANGS.map((l) => para(run(l, l.text, 'en-US', 1600), l.rtl)).join('')),
    box(2, 0.3, 5, LANGS.map((l) => para(run(l, l.text, null, 1600), l.rtl)).join('')),
  ]);

/** One run holding several scripts at once, marked en-US (as copy-paste produces). */
const singleRun = (): Promise<Uint8Array> =>
  deck([
    box(
      2,
      0.3,
      1,
      para(run(EN, 'Team नमस्ते मुंबई office and مرحبا Dubai and 東京 Tokyo', 'en-US', 2000)),
    ),
    box(
      3,
      1.5,
      1.5,
      para(
        run(EN, 'Budget बजट ₹12,34,567 (approx. $14,800) for FY2026-27 वित्त वर्ष', 'en-US', 1800),
      ),
    ),
    box(
      4,
      3.2,
      1.5,
      para(run(EN, 'Customer: محمد الأحمد, order #4521, total 1,250.00 ر.س', 'en-US', 1800), true),
    ),
  ]);

const NUMBERS = [
  'Indian grouping: ₹12,34,567 | ₹1,00,00,000 (1 crore) | 2.5 lakh users | Rs. 4,50,000',
  'Western grouping: $1,234,567.89 | €1.234.567,89 | ¥1,234,567 | 1,234,567円 | £12.50',
  'Arabic-Indic digits: ١٢٣٬٤٥٦٫٧٨ ريال | ٢٠٢٦/٠٣/١٥ | ٪١٨',
  'Extended Arabic-Indic (Persian): ۱۲۳۴۵۶ تومان | ۱۴۰۵/۰۱/۰۱',
  'Devanagari digits: ₹१२,३४,५६७ | १८% | १५/०९/२०२६',
  'Bengali digits: ৳১২,৩৪,৫৬৭ | Tamil digits: ௧௨௩',
  'Mixed: 18% | -3.5% | +0.25 pp | 1.2e6 | 3/4 | 12:30 IST | 2026-03-15 | 15.03.2026 | Q3 FY26',
];

const numbers = (): Promise<Uint8Array> =>
  deck([
    box(
      2,
      0.2,
      5.2,
      NUMBERS.map((t, k) =>
        para(
          run(
            k === 2 || k === 3 ? LANGS[1]! : k === 4 ? LANGS[0]! : k === 5 ? LANGS[8]! : EN,
            t,
            k === 2 ? 'ar-SA' : k === 3 ? 'fa-IR' : k === 4 ? 'hi-IN' : k === 5 ? 'bn-BD' : 'en-IN',
            1500,
          ),
          k === 2 || k === 3,
        ),
      ).join(''),
    ),
  ]);

/** RTL paragraphs (Arabic, Hebrew) with embedded English, numbers, URLs and emails. */
const rtlEmbedded = (): Promise<Uint8Array> =>
  deck([
    box(2, 0.3, 0.8, para(run(LANGS[1]!, 'مراجعة الربع الثالث 2026', 'ar-SA', 3200), true)) +
      box(
        3,
        1.3,
        3.5,
        [
          para(
            run(LANGS[1]!, 'تواصل معنا عبر ', 'ar-SA') +
              run(EN, 'sales@example.com', 'en-US') +
              run(LANGS[1]!, ' أو زوروا ', 'ar-SA') +
              run(EN, 'https://example.com/ar', 'en-US'),
            true,
          ),
          para(
            run(LANGS[2]!, 'המנכ"ל ', 'he-IL') +
              run(EN, 'John Okafor', 'en-US') +
              run(LANGS[2]!, ' יציג ב-15/09/2026 את התוצאות: ', 'he-IL') +
              run(EN, '$4.2M (+18%)', 'en-US'),
            true,
          ),
          para(run(LANGS[1]!, 'النقاط: ', 'ar-SA') + run(EN, 'KPI 1, KPI 2', 'en-US'), true),
        ].join(''),
      ),
  ]);

/** Chinese, Japanese, Korean side by side with full-width punctuation and altLang. */
const cjk = (): Promise<Uint8Array> =>
  deck([
    box(
      2,
      0.3,
      1.2,
      para(run(LANGS[3]!, '第3四半期の業績：売上高は42億円（前年比＋18％）。', 'ja-JP', 2000)),
    ) +
      box(
        3,
        1.6,
        1.2,
        para(run(LANGS[4]!, '第三季度业绩：收入420万美元（同比增长18％）。', 'zh-CN', 2000)),
      ) +
      box(
        4,
        2.9,
        1.2,
        para(run(LANGS[5]!, '3분기 실적: 매출 420만 달러(전년 대비 18% 증가).', 'ko-KR', 2000)),
      ) +
      box(
        5,
        4.2,
        1,
        para(
          run(
            LANGS[3]!,
            '漢字かなカナ混じりの文章と English と 한국어 の混在。',
            'ja-JP',
            1800,
          ).replace('lang="ja-JP"', 'lang="ja-JP" altLang="en-US"'),
        ),
      ),
  ]);

/** South and South-East Asian scripts with complex shaping (conjuncts, vowel signs, no spaces in Thai). */
const indic = (): Promise<Uint8Array> =>
  deck([
    box(
      2,
      0.3,
      1.2,
      para(run(LANGS[0]!, 'क्षत्रिय, श्रृंखला, द्वार, प्रज्ञा, ज्ञान: संयुक्ताक्षर परीक्षण।', 'hi-IN', 2000)),
    ) +
      box(3, 1.6, 1.2, para(run(LANGS[7]!, 'ஸ்ரீ, க்ஷ, தமிழ்நாடு அரசு அறிக்கை 2026', 'ta-IN', 2000))) +
      box(
        4,
        2.9,
        1.2,
        para(run(LANGS[8]!, 'ক্ষ, জ্ঞ, বাংলাদেশ ও পশ্চিমবঙ্গের প্রতিবেদন', 'bn-IN', 2000)),
      ) +
      box(
        5,
        4.2,
        1,
        para(run(LANGS[6]!, 'ภาษาไทยไม่มีการเว้นวรรคระหว่างคำทำให้ตัดคำยาก', 'th-TH', 2000)),
      ),
  ]);

export const family: Family = {
  name: 'language-mix',
  cases: [
    make(
      'per-slide',
      'Nine slides, one per language (hi, ar, he, ja, zh, ko, th, ta, bn) with English title and footer',
      ['languages', 'rtl', 'cjk', 'indic'],
      perSlide,
    ),
    make(
      'same-paragraph',
      'All ten languages in one paragraph, one run each with correct lang',
      ['languages', 'mixed-paragraph'],
      sameParagraph,
    ),
    make(
      'wrong-lang',
      'Non-English runs marked en-US (slide 1) or with no lang attribute (slide 2)',
      ['languages', 'wrong-lang', 'missing-lang'],
      wrongLang,
    ),
    make(
      'single-run-mix',
      'Several scripts inside one en-US run (copy-paste style), incl. RTL',
      ['languages', 'wrong-lang', 'numbers'],
      singleRun,
    ),
    make(
      'numbers-currency',
      'Indian grouping, lakh/crore, Arabic-Indic, Persian, Devanagari, Bengali and Tamil digits; INR/USD/EUR/JPY/GBP/SAR/BDT',
      ['languages', 'numbers', 'currency'],
      numbers,
    ),
    make(
      'rtl-embedded',
      'Arabic and Hebrew RTL paragraphs with embedded English names, numbers, URL and email',
      ['languages', 'rtl', 'numbers', 'urls'],
      rtlEmbedded,
    ),
    make(
      'cjk-fullwidth',
      'Japanese, Chinese, Korean with full-width punctuation; altLang',
      ['languages', 'cjk'],
      cjk,
    ),
    make(
      'indic-thai-shaping',
      'Hindi conjuncts, Tamil, Bengali and unspaced Thai',
      ['languages', 'indic', 'shaping'],
      indic,
    ),
  ],
};
