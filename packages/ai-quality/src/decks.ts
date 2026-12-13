import PptxGenJSModule from 'pptxgenjs';
import { sceneData } from './images.js';
import type { Scene } from './images.js';

// pptxgenjs ships CJS typings; under NodeNext the default import is typed as the module namespace.
type Pres = InstanceType<typeof PptxGenJSModule.default>;
type Slide = ReturnType<Pres['addSlide']>;
const NewPres = PptxGenJSModule as unknown as new () => Pres;

/** One generated test deck (never committed: built fresh on every run). */
export interface QualityDeck {
  name: string;
  /** Main language of the text: `en`, `hi` or `mixed` (English and Hindi). */
  lang: 'en' | 'hi' | 'mixed';
  /** What the deck has, for the report. */
  features: string[];
  bytes: Uint8Array;
  /** Every number shown in the deck's data tables (for the chart check). */
  tableNumbers: number[];
  /** Row and column labels of the deck's data tables. */
  tableLabels: string[];
}

interface Spec {
  name: string;
  lang: QualityDeck['lang'];
  features: string[];
  tables?: Table[];
  build: (b: Builder) => void;
}

/** A data table: header row (first cell is the corner), then label + values per row. */
interface Table {
  header: string[];
  rows: Array<[string, ...string[]]>;
}

const MASTER = 'TITLE_AND_BODY';

class Builder {
  constructor(readonly pres: Pres) {}

  /** A slide with a title placeholder and body paragraphs (one paragraph per string). */
  slide(title: string, body: string[] = [], opts: { notes?: string; bodyH?: number } = {}): Slide {
    const s = this.pres.addSlide({ masterName: MASTER });
    if (title) s.addText(title, { placeholder: 'title' });
    if (body.length)
      s.addText(
        body.map((text, i) => ({
          text,
          options: i < body.length - 1 ? { breakLine: true } : {},
        })),
        { placeholder: 'body', ...(opts.bodyH ? { h: opts.bodyH } : {}) },
      );
    if (opts.notes) s.addNotes(opts.notes);
    return s;
  }

  /** A text box (not a placeholder). */
  box(s: Slide, text: string, x: number, y: number, w: number, h: number, size = 16): void {
    s.addText(text, { x, y, w, h, fontSize: size, fontFace: 'Calibri', valign: 'top' });
  }

  table(s: Slide, t: Table, x = 0.6, y = 1.5, w = 8.8): void {
    s.addTable(
      [
        t.header.map((text) => ({ text, options: { bold: true } })),
        ...t.rows.map((r) => r.map((text) => ({ text }))),
      ],
      { x, y, w, fontSize: 14, fontFace: 'Calibri', border: { type: 'solid', color: '999999' } },
    );
  }

  picture(s: Slide, scene: Scene, x: number, y: number, w: number, h: number): void {
    s.addImage({ data: sceneData(scene), x, y, w, h });
  }
}

function newPres(): Pres {
  const pres = new NewPres();
  pres.layout = 'LAYOUT_16x9';
  pres.defineSlideMaster({
    title: MASTER,
    background: { color: 'FFFFFF' },
    objects: [
      {
        placeholder: {
          options: {
            name: 'title',
            type: 'title',
            x: 0.5,
            y: 0.3,
            w: 9,
            h: 0.9,
            fontFace: 'Calibri',
            fontSize: 30,
            bold: true,
          },
          text: '',
        },
      },
      {
        placeholder: {
          options: {
            name: 'body',
            type: 'body',
            x: 0.5,
            y: 1.35,
            w: 9,
            h: 3.9,
            fontFace: 'Calibri',
            fontSize: 18,
            valign: 'top',
          },
          text: '',
        },
      },
    ],
  });
  return pres;
}

const SALES: Table = {
  header: ['Region', 'Q1', 'Q2', 'Q3', 'Q4'],
  rows: [
    ['North', '120', '135', '150', '170'],
    ['South', '95', '110', '118', '140'],
    ['East', '80', '82', '97', '105'],
    ['West', '130', '128', '145', '160'],
  ],
};

const BUDGET: Table = {
  header: ['Department', 'Budget 2026 (Rs)', 'Share'],
  rows: [
    ['Marketing', '₹1,20,000', '24%'],
    ['Engineering', '₹2,10,000', '42%'],
    ['Operations', '₹95,000', '19%'],
    ['Training', '₹75,000', '15%'],
  ],
};

const SPECS: Spec[] = [
  {
    name: 'quarterly-review',
    lang: 'en',
    features: ['titles', 'numbers', 'dates', 'urls', 'notes', 'picture'],
    build: (b) => {
      b.slide('Q3 2026 Quarterly Business Review', [
        'Prepared by the finance team of Acme Analytics for the board meeting on 14 October 2026.',
      ]);
      b.slide(
        'Results',
        [
          'Revenue grew 12% year on year to Rs 4.2 crore in Q3 2026, mainly because of strong demand from new enterprise customers in Pune and Bengaluru.',
          'Gross margin improved from 61.5% to 64.0% after we renegotiated our cloud hosting contract in July.',
          'Customer churn was 2.1% per month, which is basically about the same as it was in the previous quarter.',
        ],
        { notes: 'Stress the margin gain; churn is flat.' },
      );
      const s = b.slide('Some things about hiring', [
        'We hired 18 engineers and 6 sales people during the quarter, so the total headcount is now 142 people.',
        'The new office in Hyderabad opened on 1 September 2026 and has space for 60 people.',
      ]);
      b.picture(s, 'barChart', 6.4, 3.4, 2.6, 1.8);
      b.slide('Next steps', [
        'Launch the self-serve plan by 30 November 2026 and publish pricing at https://acme.example.com/pricing so that customers can find it.',
        'Hire a head of customer success before the end of the year to reduce churn below 1.5%.',
      ]);
    },
  },
  {
    name: 'sales-by-region',
    lang: 'en',
    features: ['table', 'numbers'],
    tables: [SALES],
    build: (b) => {
      b.slide('Sales by region', []);
      const s = b.pres.addSlide({ masterName: MASTER });
      s.addText('Units sold by region and quarter, 2026', { placeholder: 'title' });
      b.table(s, SALES, 0.5, 1.4, 5.2);
      b.slide('Comments', [
        'The North region had the strongest growth in units, up from 120 in Q1 to 170 in Q4.',
        'The East region is still the smallest market and grew more slowly than the other regions.',
      ]);
    },
  },
  {
    name: 'marketing-plan-long',
    lang: 'en',
    features: ['long text', 'wordy'],
    build: (b) => {
      b.slide('Marketing plan for the 2027 financial year', [
        'In order to be able to reach the ambitious growth targets that have been set for the next financial year, it is absolutely essential that we make sure that all of our marketing activities are very closely aligned with the overall sales strategy of the company.',
        'At this point in time we are currently spending approximately 40% of the total marketing budget on events, which, generally speaking, tend to deliver a lower return on investment than digital campaigns do.',
      ]);
      b.slide('Channels we would like to focus on going forward', [
        'Going forward, we would like to propose that the team should really focus the majority of its efforts on search advertising, webinars and partner co-marketing, because these are the channels that have historically generated the highest number of qualified leads for us.',
        'It is also worth mentioning the fact that our webinars had an average attendance of 320 people per session last year, which is quite a lot higher than the industry average of around 150 people.',
        'Due to the fact that social media has not produced many leads, we think that it would probably make sense to reduce our spending on paid social by somewhere in the region of 25%.',
      ]);
      b.slide('Measuring success', [
        'We will be measuring the success of each and every campaign on a monthly basis by looking at the cost per qualified lead, which should ideally be below Rs 2,500, as well as the overall pipeline that is generated.',
      ]);
    },
  },
  {
    name: 'startup-pitch-short',
    lang: 'en',
    features: ['short text', 'vague titles'],
    build: (b) => {
      b.slide('Slide 1', ['Smart irrigation for small farms in India.']);
      b.slide('Overview', [
        'Farmers waste up to 40% of water.',
        'Our sensor costs Rs 1,999.',
        'Works offline, sends SMS alerts.',
      ]);
      b.slide('Stuff', [
        '2,300 farms use it in Maharashtra.',
        'Revenue: Rs 85 lakh in 2026.',
        'Raising Rs 6 crore seed round.',
      ]);
      b.slide('Team', ['Founded by Priya Nair and Arjun Mehta, ex-IIT Bombay.']);
    },
  },
  {
    name: 'hindi-product',
    lang: 'hi',
    features: ['Hindi', 'Devanagari', 'numbers'],
    build: (b) => {
      b.slide('हमारा नया उत्पाद', [
        'हमारा नया मोबाइल ऐप किसानों को मौसम की जानकारी और फसल की सही कीमत एक ही जगह पर देता है, ताकि वे बेहतर फैसले ले सकें।',
      ]);
      b.slide('मुख्य बातें', [
        'ऐप का इस्तेमाल अब 12 राज्यों में 45,000 से ज़्यादा किसान कर रहे हैं और यह संख्या हर महीने लगभग 8% बढ़ रही है।',
        'सदस्यता की कीमत केवल ₹99 प्रति माह है और पहले 30 दिन बिल्कुल मुफ़्त हैं।',
      ]);
      b.slide('आगे की योजना', [
        'मार्च 2027 तक हम ऐप को तमिल, तेलुगु और बंगाली भाषाओं में भी शुरू करना चाहते हैं, जिससे और ज़्यादा किसान इससे जुड़ सकें।',
      ]);
    },
  },
  {
    name: 'hinglish-mixed',
    lang: 'mixed',
    features: ['mixed English and Hindi', 'numbers'],
    build: (b) => {
      b.slide('Team update - टीम अपडेट', [
        'इस हफ़्ते हमने 3 नए clients onboard किए और उनकी total billing ₹4,50,000 है।',
        'Next week की priority है dashboard का नया version launch करना, जो 20 December 2026 तक live होना चाहिए।',
        'सभी लोग please अपनी timesheet शुक्रवार शाम 6 बजे तक submit कर दें।',
      ]);
      b.slide('Customer feedback', [
        'Customers को नया report feature बहुत पसंद आया, लेकिन loading speed के बारे में कुछ शिकायतें मिली हैं।',
      ]);
    },
  },
  {
    name: 'photo-gallery',
    lang: 'en',
    features: ['pictures', 'decorative line'],
    build: (b) => {
      const s1 = b.slide('Our brand', [
        'The new logo will be used on all products from January 2027.',
      ]);
      b.picture(s1, 'logo', 6.8, 2.6, 2.2, 2.2);
      const s2 = b.slide('Annual offsite in Goa', [
        'The team watched the sunset on the last evening.',
      ]);
      b.picture(s2, 'sunset', 5.2, 2.4, 3.8, 2.4);
      b.picture(s2, 'divider', 0.5, 5.1, 9, 0.08);
      const s3 = b.slide('Independence Day celebration', [
        'Our offices in Delhi and Mumbai celebrated together on 15 August.',
      ]);
      b.picture(s3, 'tricolour', 6.2, 2.6, 3, 2);
      const s4 = b.slide('Growth at a glance', ['Monthly active users grew in every quarter.']);
      b.picture(s4, 'barChart', 5.8, 2.2, 3.4, 2.6);
    },
  },
  {
    name: 'native-charts',
    lang: 'en',
    features: ['native charts'],
    build: (b) => {
      const s1 = b.slide('Website visitors', []);
      s1.addChart(
        b.pres.ChartType.line,
        [
          {
            name: 'Visitors (thousands)',
            labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
            values: [12, 15, 14, 19, 23, 27],
          },
        ],
        { x: 0.8, y: 1.4, w: 8.4, h: 3.8, showLegend: true },
      );
      const s2 = b.slide('Where our customers are', []);
      s2.addChart(
        b.pres.ChartType.pie,
        [{ name: 'Customers', labels: ['India', 'UAE', 'UK', 'USA'], values: [62, 14, 11, 13] }],
        { x: 2, y: 1.4, w: 6, h: 3.8, showLegend: true },
      );
    },
  },
  {
    name: 'budget-table',
    lang: 'en',
    features: ['table', 'currency', 'percentages', 'Indian number format'],
    tables: [BUDGET],
    build: (b) => {
      const s = b.pres.addSlide({ masterName: MASTER });
      s.addText('Budget by department, 2026', { placeholder: 'title' });
      b.table(s, BUDGET, 0.5, 1.4, 5.5);
      b.slide('Notes on the budget', [
        'Engineering receives the largest share of the budget, 42%, because of the platform rebuild.',
      ]);
    },
  },
  {
    name: 'contacts-links',
    lang: 'en',
    features: ['emails', 'phone numbers', 'urls', 'hyperlink'],
    build: (b) => {
      b.slide('How to reach us', [
        'For sales questions, write to sales@acme.example.com or call +91 98765 43210 between 9 am and 6 pm IST.',
        'Our support portal at https://support.acme.example.com is open 24 hours a day, 7 days a week.',
      ]);
      const s = b.slide('Read more', []);
      s.addText(
        [
          { text: 'The full annual report is available on our ' },
          {
            text: 'investor relations page',
            options: { hyperlink: { url: 'https://acme.example.com/ir' } },
          },
          { text: ' and was published on 2 June 2026.' },
        ],
        { x: 0.5, y: 1.5, w: 9, h: 1, fontSize: 18, fontFace: 'Calibri' },
      );
    },
  },
  {
    name: 'messy-layout',
    lang: 'en',
    features: [
      'near-miss alignment',
      'uneven gaps',
      'stretched picture',
      'off-theme colour',
      'mixed sizes',
      'vague link',
    ],
    build: (b) => {
      const s = b.pres.addSlide({ masterName: MASTER });
      s.addText('Our services', { placeholder: 'title' });
      b.box(s, 'Consulting for retail chains', 0.5, 1.5, 2.6, 0.8);
      b.box(s, 'Data platform setup', 0.56, 2.45, 2.6, 0.8);
      b.box(s, 'Training and support', 0.5, 3.75, 2.6, 0.8);
      s.addImage({ data: sceneData('wide'), x: 6, y: 1.5, w: 2.5, h: 2.5 });
      s.addText(
        [
          { text: 'Important: ', options: { fontSize: 20, bold: true } },
          { text: 'all prices exclude GST.', options: { fontSize: 14 } },
        ],
        { x: 3.4, y: 4.6, w: 5.5, h: 0.6, fontFace: 'Calibri', color: 'FF6600' },
      );
      const t = b.slide('Contact', []);
      t.addText(
        [
          { text: 'To book a call, ' },
          { text: 'click here', options: { hyperlink: { url: 'https://acme.example.com/book' } } },
          { text: '.' },
        ],
        { x: 0.5, y: 1.5, w: 9, h: 0.8, fontSize: 18, fontFace: 'Calibri' },
      );
      const u = b.pres.addSlide({ masterName: MASTER });
      u.addText('Thank you', {
        x: 1,
        y: 2,
        w: 8,
        h: 1.2,
        fontSize: 44,
        bold: true,
        align: 'center',
      });
    },
  },
];

function numbersOf(t: Table): number[] {
  const out: number[] = [];
  for (const r of t.rows)
    for (const cell of r.slice(1)) {
      const n = Number(cell.replace(/[₹,%\s]/g, ''));
      if (Number.isFinite(n)) out.push(n);
    }
  return out;
}

/** Builds every quality deck (or only those named). */
export async function buildQualityDecks(only?: readonly string[]): Promise<QualityDeck[]> {
  const out: QualityDeck[] = [];
  for (const spec of SPECS) {
    if (only && !only.includes(spec.name)) continue;
    const pres = newPres();
    spec.build(new Builder(pres));
    const bytes = (await pres.write({ outputType: 'uint8array' })) as Uint8Array;
    const tables = spec.tables ?? [];
    out.push({
      name: spec.name,
      lang: spec.lang,
      features: spec.features,
      bytes,
      tableNumbers: tables.flatMap(numbersOf),
      tableLabels: tables.flatMap((t) => [...t.header, ...t.rows.map((r) => r[0])]),
    });
  }
  return out;
}

export const DECK_NAMES: readonly string[] = SPECS.map((s) => s.name);
